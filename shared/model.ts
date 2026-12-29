export type Variant = "broken" | "quiet" | "fixed";
export type Provenance = {
  sessionId: string;
  commit: string;
  checkpointCommit: string;
  checkpointRef: string;
  transcriptSha256: string;
  transcriptExcerpt: string;
  agent: string;
  model: string;
  decisionPath: string;
  editPath: string;
  editCommit: string;
  editBlobSha256: string;
};
export type Proposal = {
  variant: Variant;
  path: string;
  baseBlob: string;
  resultBlob: string;
  before: string;
  after: string;
  diff: string;
  baseHash: string;
  resultHash: string;
  diffHash: string;
  hash: string;
};
export type Correlation = {
  intake?: number[];
  comparisonId: string;
  proposalHash: string;
  transactionId: string;
  rootSpanId: string;
};
export type Decision = {
  proof?: Provenance;
  source: "sample" | "entire";
  checkpoint: string;
  title: string;
  rationale: string;
  recordedAt: string;
};
export type Span = {
  name: string;
  startMs: number;
  durationMs: number;
  status: "ok" | "error";
};
export type Observation = {
  proposal?: Proposal;
  variant: Variant;
  orderId: string;
  first: { status: number; receipt: string | null };
  retry: { status: number; receipt: string | null };
  shipments: { id: string; orderId: string }[];
  trace: {
    id: string;
    startedAt: string;
    correlation?: Correlation;
    transaction: string;
    durationMs: number;
    spans: Span[];
    errors: {
      eventId: string;
      type: string;
      message: string;
      traceId: string;
    }[];
  };
};
export type Contract = {
  decision: Decision;
  reviewer: string;
  note: string;
  expectations: {
    status: 200;
    sameReceipt: true;
    shipments: 1;
    lookupSpan: "order.lookup";
    requiredSpan: "receipt.reuse";
    traceRule: "ordered-clean-pair-v1";
  };
  version: number;
  previous: string | null;
  approvedAt: string;
  hash: string;
};
export type Check = {
  id: string;
  label: string;
  expected: string;
  actual: string;
  passed: boolean;
};
export type Result = {
  observation: Observation;
  checks: Check[];
  verdict: "failed" | "verified" | "inconclusive";
};
export type Run = {
  id: string;
  contractHash: string;
  performedAt: string;
  results: Result[];
  hash: string;
};
export type History = { contracts: Contract[]; runs: Run[] };
export type Store = {
  history(): Promise<History>;
  approve(contract: Contract): Promise<void>;
  record(run: Run): Promise<void>;
};

export type Workspace = History & {
  engine: "SQLite" | "Convex" | "Browser";
  reference?: History;
  sample: Decision;
  linked: Decision;
  commentary: string;
  proposals: Proposal[];
  incident: Observation;
};
