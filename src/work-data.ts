import {
  isPathSegment,
  uniqueKeys,
  parseEvidence,
  validatePolicy,
  type Policy,
  type Rule,
} from "../shared/assessment";
import { readCase, type CaseFile, type Candidate } from "../shared/cases";
import type { History } from "../shared/model";
import credit from "../fixtures/review-policy.json";
import quiet from "../fixtures/review-quiet.json";
import fixed from "../fixtures/review-fixed.json";

export type Seed = { policy: Policy; candidates: Candidate[]; note: string };
export const operations: Record<Rule["op"], string> = {
  eq: "Equals",
  same: "Matches field",
  count: "Item count",
  lte: "At most",
  gte: "At least",
  exists: "Is present",
};
export const blankRule = (): Rule => ({ path: "", op: "eq", value: "" });
export const blankPolicy = (): Policy => ({
  name: "",
  service: "",
  reviewer: "",
  source: "",
  rationale: "",
  rules: [blankRule()],
});
export const pretty = (value: unknown) => JSON.stringify(value, null, 2);
export function downloadFile(obj: unknown, name: string, formatted = false) {
  const a = document.createElement("a");
  a.download = name;
  a.href = URL.createObjectURL(
    new Blob([formatted ? pretty(obj) : JSON.stringify(obj)], {
      type: "application/json",
    }),
  );
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const order: Policy = {
  name: "One shipment per order",
  service: "fulfillment",
  reviewer: "",
  source: "Shipping policy",
  rationale:
    "After a lost confirmation, a retry must return the original receipt and leave exactly one shipment.",
  rules: [
    { path: "retry.status", op: "eq", value: "200" },
    { path: "retry.receipt", op: "same", value: "first.receipt" },
    { path: "shipments", op: "count", value: "1" },
    { path: "trace.errors", op: "count", value: "0" },
  ],
};
const delivery = (duplicate: boolean) => ({
  first: { receipt: "RCPT-1042" },
  retry: { status: 200, receipt: duplicate ? "RCPT-1042-2" : "RCPT-1042" },
  shipments: duplicate ? ["SHP-001", "SHP-002"] : ["SHP-001"],
  trace: { errors: [] },
});
const webhook: Policy = {
  name: "Deliver an event once",
  service: "webhooks",
  source: "Event delivery policy",
  reviewer: "",
  rationale:
    "When a sender retries, acknowledge the same event within 250 ms without triggering a second delivery.",
  rules: [
    { path: "event.id", op: "same", value: "ack.eventId" },
    { path: "deliveries", op: "count", value: "1" },
    { path: "ack.latencyMs", op: "lte", value: "250" },
  ],
};
const pair = (a: Record<string, unknown>, b: Record<string, unknown>) => [
  { label: "Candidate A", evidence: a },
  { label: "Candidate B", evidence: b },
];
const note =
  "Template with two synthetic inputs. Edit the contract, then replace the inputs with your own JSON or try the examples.";
export const presets: Seed[] = [
  { policy: order, candidates: pair(delivery(true), delivery(false)), note },
  {
    policy: { ...validatePolicy(credit), reviewer: "" },
    candidates: pair(quiet, fixed),
    note,
  },
  {
    policy: webhook,
    candidates: pair(
      {
        event: { id: "evt-19" },
        ack: { eventId: "evt-19", latencyMs: 195 },
        deliveries: ["del-1", "del-2"],
      },
      {
        event: { id: "evt-19" },
        ack: { eventId: "evt-19", latencyMs: 120 },
        deliveries: ["del-1"],
      },
    ),
    note,
  },
];

export async function loadJSON(file: File, max = 5242880) {
  if (!file.size || file.size > max)
    throw new Error(
      "Choose a non-empty JSON file up to " +
        (max === 5242880 ? "5 MiB" : "512 KiB") +
        ".",
    );
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(
      await file.arrayBuffer(),
    );
    JSON.parse(text);
  } catch {
    throw new Error(
      "Could not read JSON. Check the file format and try again.",
    );
  }
  return text;
}

export async function intake(file: File): Promise<Seed | CaseFile> {
  const text = await loadJSON(file),
    value = JSON.parse(text);
  if (value?.format === "decision-firewall/1") return readCase(text);
  if (
    typeof value?.format === "string" &&
    value.format.startsWith("decision-firewall/")
  )
    throw new Error("Unsupported review file version.");
  if (Array.isArray(value?.contracts) && Array.isArray(value?.runs)) {
    uniqueKeys(text);
    const history = value as History;
    return reviewReplay(history);
  }
  const data = parseEvidence(text);
  if ("rules" in data && "service" in data && "rationale" in data) {
    return {
      policy: { ...validatePolicy(data), reviewer: "" },
      candidates: [],
      note: "Imported contract. Review each rule before approving a local copy.",
    };
  }
  return {
    policy: {
      ...blankPolicy(),
      name: file.name.replace(/\.json$/i, "").slice(0, 120),
    },
    candidates: [{ label: "Candidate A", evidence: data }],
    note: "Evidence loaded. Add the fields you want to check and set the expected values independently.",
  };
}

export function fieldPaths(data: Record<string, unknown>) {
  const paths: string[] = [];
  function visit(item: unknown, key: string) {
    if (paths.length >= 120 || key.length > 256) return;
    if (key) paths.push(key);
    if (item && typeof item === "object") {
      for (const [k, v] of Object.entries(item)) {
        if (!isPathSegment(k)) continue;
        visit(v, key ? key + "." + k : k);
        if (paths.length >= 120) break;
      }
    }
  }
  visit(data, "");
  return paths;
}

export async function appendedRun(file: CaseFile, input: File) {
  const next = await readCase(await loadJSON(input));
  const sameContract =
    next.id === file.id &&
    next.revisions.length === file.revisions.length &&
    next.revisions.every(
      (version, i) => version.hash === file.revisions[i].hash,
    );
  const extendsRuns =
    next.runs.length === file.runs.length + 1 &&
    file.runs.every((run, i) => run.hash === next.runs[i].hash) &&
    next.runs.at(-1)?.revision === file.revisions.at(-1)?.hash;
  if (!sameContract || !extendsRuns)
    throw new Error(
      "Expected exactly one new run on this review’s current history. Export the latest review and run the command again.",
    );
  return next;
}

export async function reviewReplay(history: History): Promise<Seed> {
  const { assertHistory } = await import("../shared/verify");
  await assertHistory(history);
  const run = history.runs.at(-1),
    contract = history.contracts.find((c) => c.hash === run?.contractHash);
  if (!run || !contract)
    throw new Error("The order export contains no completed replay.");
  return {
    policy: {
      ...order,
      name: contract.decision.title,
      rationale: contract.decision.rationale,
      source: contract.decision.checkpoint,
    },
    note: "Order replay checked. Review these business rules before rechecking its three observations. The original trace verdict is separate.",
    candidates: run.results.map((r) => ({
      label: r.observation.variant,
      evidence: parseEvidence(JSON.stringify(r.observation)),
    })),
  };
}
