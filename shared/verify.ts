import { digest, intact } from "./hash.ts";
import type {
  Check,
  Contract,
  Decision,
  History,
  Observation,
  Result,
  Run,
} from "./model.ts";

// Pins cover the baseline, the reviewed diff, the resulting source and Git blob IDs.
export const proposalHashes = Object.freeze({
  broken: "80be6c43b6acf0fbf8d71ce1359f8569366ff783dce790a7c62fa6976d394619",
  quiet: "975383dbb00472a7749c22edd2430244657e67edca29ab40730cfbb004144ce7",
  fixed: "1655105512c229f77ea47f9b16ecdb4cfa4d42bdf11f9bfa7b86da1c6aedcae8",
});

// One demonstrated, independently verifiable checkpoint. Arbitrary imports
// cannot claim the bundled proof or inherit its verified status.
export const decisionPin =
  "debbe2c08459acb5ad1f39fb776f058983f063a39f662f9edbdac3d6a341b4f7";
export const expectations = Object.freeze({
  status: 200,
  sameReceipt: true,
  shipments: 1,
  lookupSpan: "order.lookup",
  requiredSpan: "receipt.reuse",
  traceRule: "ordered-clean-pair-v1",
} as const);
export const variants = ["broken", "quiet", "fixed"] as const;

function requireValue(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

export async function makeContract(
  decision: Decision,
  reviewer: string,
  note: string,
  previous: Contract | null,
): Promise<Contract> {
  const body = {
    decision,
    reviewer: reviewer.trim(),
    note: note.trim(),
    expectations,
    version: (previous?.version ?? 0) + 1,
    previous: previous?.hash ?? null,
    approvedAt: new Date().toISOString(),
  };
  const contract = { ...body, hash: await digest(body) };
  await assertContract(contract, previous);
  return contract;
}

export async function assertContract(c: Contract, previous: Contract | null) {
  requireValue(
    c.previous === (previous?.hash ?? null) &&
      c.version === (previous?.version ?? 0) + 1,
    "Stale contract version. Reload before approving.",
  );
  requireValue(
    c.reviewer.trim().length >= 2 &&
      c.reviewer.length <= 40 &&
      c.note.length <= 240,
    "Use a reviewer alias of 2–40 characters and a note of at most 240.",
  );
  requireValue(
    c.decision.title.trim() &&
      c.decision.rationale.trim() &&
      c.decision.checkpoint.trim() &&
      ["sample", "entire"].includes(c.decision.source) &&
      Number.isFinite(Date.parse(c.decision.recordedAt)) &&
      Number.isFinite(Date.parse(c.approvedAt)) &&
      Date.parse(c.decision.recordedAt) <= Date.parse(c.approvedAt) &&
      (!previous ||
        Date.parse(previous.approvedAt) <= Date.parse(c.approvedAt)),
    "Invalid decision or approval.",
  );
  requireValue(
    (await digest(c.expectations)) === (await digest(expectations)),
    "Unexpected acceptance policy.",
  );
  if (c.decision.proof) {
    requireValue(
      (await digest(c.decision)) === decisionPin,
      "Entire decision differs from the pinned transcript.",
    );
  }
  requireValue(await intact(c), "Approval digest mismatch.");
}

type Trace = Observation["trace"];

function requireTrace(trace: Trace) {
  requireValue(
    trace && Array.isArray(trace.spans) && Array.isArray(trace.errors),
    "Missing or malformed trace evidence.",
  );
}

function validId(id: string) {
  return (
    typeof id === "string" && /^[a-f0-9]{32}$/.test(id) && id !== "0".repeat(32)
  );
}

function validTiming(trace: Trace) {
  return (
    Number.isFinite(Date.parse(trace.startedAt)) &&
    Number.isFinite(trace.durationMs) &&
    trace.durationMs > 0 &&
    trace.spans.every(
      (s) =>
        Number.isFinite(s.startMs) &&
        s.startMs >= 0 &&
        Number.isFinite(s.durationMs) &&
        s.durationMs >= 0 &&
        s.startMs + s.durationMs <= trace.durationMs,
    )
  );
}

// The toy endpoint emits two sequential child spans on a successful retry.
// Seeing receipt.reuse alongside a new shipment is contradictory evidence.
export function corroboratesRetry(
  trace: Trace,
  policy: Contract["expectations"],
) {
  const [lookup, reuse] = trace.spans;
  return (
    validId(trace.id) &&
    validTiming(trace) &&
    trace.errors.length === 0 &&
    trace.transaction === "POST /orders/:id/confirm" &&
    trace.spans.length === 2 &&
    lookup?.name === policy.lookupSpan &&
    lookup.status === "ok" &&
    reuse?.name === policy.requiredSpan &&
    reuse.status === "ok" &&
    lookup.startMs + lookup.durationMs <= reuse.startMs
  );
}

// Only the read-back ledger, HTTP observations and SDK evidence enter the oracle.
// Neither the implementation label nor the presence of an alert sets a business result.
export function evaluate(
  o: Observation,
  policy: Contract["expectations"],
): Result {
  const { first, retry, shipments, trace } = o;
  requireTrace(trace);
  const checks: Check[] = [
    {
      id: "status",
      label: "Retry response",
      expected: "HTTP " + policy.status,
      actual: "HTTP " + retry.status,
      passed: retry.status === policy.status,
    },
    {
      id: "receipt",
      label: "Original receipt",
      expected: first.receipt ?? "Original ID",
      actual: retry.receipt ?? "No receipt",
      passed: Boolean(first.receipt && retry.receipt === first.receipt),
    },
    {
      id: "shipments",
      label: "Shipment count",
      expected: String(policy.shipments),
      actual: String(shipments.length),
      passed:
        shipments.length === policy.shipments &&
        shipments.every((s) => s.id.length > 0 && s.orderId === o.orderId),
    },
  ];
  const healthy = corroboratesRetry(trace, policy);
  const verdict = checks.some((c) => !c.passed)
    ? "failed"
    : healthy && first.status === 200 && o.orderId === "ORD-1042"
      ? "verified"
      : "inconclusive";
  return { observation: o, checks, verdict };
}

export async function makeRun(
  observations: Observation[],
  contract: Contract,
): Promise<Run> {
  const body = {
    id:
      observations[0]?.trace?.correlation?.comparisonId ?? crypto.randomUUID(),
    contractHash: contract.hash,
    performedAt: new Date().toISOString(),
    results: observations.map((o) => evaluate(o, contract.expectations)),
  };
  const run = { ...body, hash: await digest(body) };
  await assertRun(run, contract);
  return run;
}

export async function assertRun(run: Run, contract: Contract) {
  requireValue(
    run.contractHash === contract.hash,
    "Stale contract. Reload before replaying.",
  );
  requireValue(
    (await intact(contract)) && (await intact(run)),
    "Evidence digest mismatch.",
  );
  requireValue(
    run.results.length === variants.length &&
      run.id &&
      Number.isFinite(Date.parse(run.performedAt)),
    "Incomplete comparison.",
  );
  const traces = new Set<string>();
  const transactions = new Set<string>();
  const rootSpans = new Set<string>();
  // v1 exports predate the Git proposals and are read-only. Mixed formats fail.
  const hasPatches =
    contract.decision.proof ||
    run.results.some(
      (r) => r.observation.proposal || r.observation.trace?.correlation,
    );
  if (hasPatches) {
    requireValue(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
        run.id,
      ),
      "Invalid comparison ID.",
    );
    requireValue(
      Date.parse(contract.approvedAt) <= Date.parse(run.performedAt),
      "Replay predates approval.",
    );
  }
  for (const [i, result] of run.results.entries()) {
    const o = result.observation;
    requireValue(
      o.variant === variants[i] &&
        o.orderId === "ORD-1042" &&
        o.first.status === 200 &&
        o.first.receipt === "RCPT-1042",
      "Replay inputs differ.",
    );
    requireTrace(o.trace);
    if (hasPatches) {
      const patch = o.proposal;
      const link = o.trace.correlation;
      requireValue(
        patch &&
          patch.variant === o.variant &&
          patch.hash === proposalHashes[o.variant] &&
          (await intact(patch)),
        "Proposal differs from the reviewed Git patch.",
      );
      requireValue(
        link &&
          link.comparisonId === run.id &&
          link.proposalHash === patch.hash &&
          validId(link.transactionId) &&
          !transactions.has(link.transactionId) &&
          /^[0-9a-f]{16}$/.test(link.rootSpanId) &&
          link.rootSpanId !== "0".repeat(16) &&
          !rootSpans.has(link.rootSpanId),
        "Uncorrelated Sentry transaction.",
      );
      requireValue(
        o.trace.transaction === "POST /orders/:id/confirm" &&
          o.trace.spans.length > 0,
        "Incomplete retry transaction.",
      );
      const sent =
        run.results[0].observation.trace.correlation?.intake !== undefined;
      requireValue(
        sent === (link.intake !== undefined) &&
          (!sent ||
            (Array.isArray(link.intake) &&
              link.intake.length === 1 + o.trace.errors.length &&
              link.intake.every(
                (n) => Number.isInteger(n) && n >= 200 && n < 300,
              ))),
        "Incomplete development intake evidence.",
      );
      rootSpans.add(link.rootSpanId);
      transactions.add(link.transactionId);
      const proof = contract.decision.proof;
      if (proof)
        requireValue(
          proof.editPath === patch.path &&
            proof.editBlobSha256 === patch.baseHash,
          "Proposal does not match the decision's edit location.",
        );
    }
    requireValue(
      validId(o.trace.id) && validTiming(o.trace),
      "Invalid trace ID or timing.",
    );
    requireValue(
      o.trace.errors.every((error) => error.traceId === o.trace.id),
      "Unrelated error evidence.",
    );
    requireValue(
      o.trace.errors.every(
        (error) => validId(error.eventId) && error.type && error.message,
      ),
      "Incomplete incident event.",
    );
    if (o.variant === "broken") {
      requireValue(
        o.retry.status === 500 &&
          o.trace.transaction === "POST /orders/:id/confirm" &&
          o.trace.errors.some((error) => error.type === "DuplicateOrderError"),
        "Missing baseline incident.",
      );
    }
    requireValue(!traces.has(o.trace.id), "Trace reused across variants.");
    traces.add(o.trace.id);
    requireValue(
      (await digest(result)) ===
        (await digest(evaluate(o, contract.expectations))),
      "Verdict conflicts with observations.",
    );
  }
}

export async function assertHistory(history: History) {
  const versions = new Map<string, Contract>();
  const seenRuns = new Set<string>();
  let previous: Contract | null = null;
  for (const contract of history.contracts) {
    await assertContract(contract, previous);
    versions.set(contract.hash, contract);
    previous = contract;
  }
  for (const run of history.runs) {
    requireValue(!seenRuns.has(run.id), "Duplicate replay ID.");
    seenRuns.add(run.id);
    const contract = versions.get(run.contractHash);
    requireValue(contract, "Missing contract for replay.");
    await assertRun(run, contract);
  }
}
