import {
  assess,
  parseEvidence,
  uniqueKeys,
  validatePolicy,
  type Assessment,
  type Policy,
} from "./assessment.ts";
import { digest } from "./hash.ts";

export type Candidate = { label: string; evidence: Record<string, unknown> };
export type Revision = {
  version: number;
  approvedAt: string;
  policy: Policy;
  previous: string | null;
  hash: string;
};
export type Evaluation = {
  id: string;
  createdAt: string;
  revision: string;
  candidates: (Candidate & { assessment: Assessment })[];
  hash: string;
};
export type CaseFile = {
  format: "decision-firewall/1";
  id: string;
  revisions: Revision[];
  runs: Evaluation[];
};

const format = "decision-firewall/1";
const limit = 5 * 1024 * 1024;
const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
function ensure(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function checkSize(text: string) {
  ensure(
    typeof text === "string" &&
      text.length <= limit &&
      new TextEncoder().encode(text).length <= limit,
    "The review exceeds 5 MiB. Use smaller evidence or start a separate review.",
  );
}

function checkId(id: string) {
  ensure(typeof id === "string" && uuid.test(id), "Invalid review or run ID.");
}

function lastTime(file: CaseFile): number {
  return Math.max(
    Date.parse(file.revisions.at(-1)?.approvedAt ?? "") || 0,
    Date.parse(file.runs.at(-1)?.createdAt ?? "") || 0,
  );
}

// Revisions and runs have a single ordering, even when created in the same tick.
function nextTime(file: CaseFile) {
  return new Date(Math.max(Date.now(), lastTime(file) + 1)).toISOString();
}

function checkTime(file: CaseFile, stamp: string) {
  ensure(
    typeof stamp === "string" &&
      stamp.length === 24 &&
      Date.parse(stamp) > lastTime(file) &&
      new Date(stamp).toISOString() === stamp,
    "Invalid or out-of-order review timestamp.",
  );
}

// Each entry commits to both preceding heads, including the last run before
// re-approval. These are consistency checks, not signatures or user identities.
async function seal<T extends object>(file: CaseFile, entry: T) {
  const hash = await digest({
    format,
    caseId: file.id,
    previousRun: file.runs.at(-1)?.hash ?? null,
    entry,
  });
  return { ...entry, hash };
}

async function revision(file: CaseFile, policy: Policy, approvedAt: string) {
  ensure(file.revisions.length < 100, "A review can have up to 100 versions.");
  checkTime(file, approvedAt);
  return seal(file, {
    version: file.revisions.length + 1,
    approvedAt,
    policy: validatePolicy(policy),
    previous: file.revisions.at(-1)?.hash ?? null,
  });
}

async function evaluation(
  file: CaseFile,
  input: Candidate[],
  id: string,
  createdAt: string,
) {
  const active = file.revisions.at(-1);
  ensure(active, "Approve a contract before comparing evidence.");
  ensure(file.runs.length < 500, "A review can have up to 500 runs.");
  checkId(id);
  ensure(!file.runs.some((r) => r.id === id), "Duplicate run ID.");
  checkTime(file, createdAt);
  ensure(
    Array.isArray(input) && input.length >= 1 && input.length <= 6,
    "Compare 1 to 6 candidates.",
  );
  const labels = new Set<string>();
  const candidates = Array.from(input, (item, index) => {
    const label = typeof item?.label === "string" ? item.label.trim() : "";
    ensure(
      label && label.length <= 80,
      "Give candidate " + (index + 1) + " a label of 1 to 80 characters.",
    );
    const key = label.toLowerCase();
    ensure(!labels.has(key), "Give each candidate a distinct label.");
    labels.add(key);
    // Check the original values before JSON.stringify could turn Infinity into null.
    const assessment = assess(active.policy, item.evidence);
    const evidence = parseEvidence(JSON.stringify(item.evidence));
    return { label, evidence, assessment };
  });
  return seal(file, { id, createdAt, revision: active.hash, candidates });
}

export async function approve(
  policy: Policy,
  file?: CaseFile,
): Promise<CaseFile> {
  const checked = validatePolicy(policy);
  const next: CaseFile =
    file === undefined
      ? { format, id: crypto.randomUUID(), revisions: [], runs: [] }
      : await readCase(JSON.stringify(file));
  next.revisions.push(await revision(next, checked, nextTime(next)));
  checkSize(JSON.stringify(next));
  return next;
}

export async function evaluate(
  file: CaseFile,
  candidates: Candidate[],
): Promise<CaseFile> {
  const input = structuredClone(candidates);
  const next = await readCase(JSON.stringify(file));
  next.runs.push(
    await evaluation(next, input, crypto.randomUUID(), nextTime(next)),
  );
  checkSize(JSON.stringify(next));
  return next;
}

// Ignore JSON object key order. Compare every field, including supplied verdicts,
// to an independently rebuilt entry. Do not trust an imported result or hash.
function matches(raw: unknown, expected: unknown): boolean {
  if (raw === expected) return true;
  if (
    !raw ||
    !expected ||
    typeof raw !== "object" ||
    typeof expected !== "object"
  )
    return false;
  if (Array.isArray(raw) !== Array.isArray(expected)) return false;
  const keys = Object.keys(expected);
  return (
    Object.keys(raw).length === keys.length &&
    keys.every(
      (key) =>
        Object.hasOwn(raw, key) &&
        matches(
          (raw as Record<string, unknown>)[key],
          (expected as Record<string, unknown>)[key],
        ),
    )
  );
}

export async function readCase(text: string): Promise<CaseFile> {
  checkSize(text);
  let raw: CaseFile;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("Expected a valid Decision Firewall review JSON file.");
  }
  ensure(
    raw?.format === format &&
      Object.keys(raw).length === 4 &&
      Array.isArray(raw.revisions) &&
      raw.revisions.length >= 1 &&
      raw.revisions.length <= 100 &&
      Array.isArray(raw.runs) &&
      raw.runs.length <= 500,
    "Expected a Decision Firewall review with an approved policy.",
  );
  checkId(raw.id);
  const file: CaseFile = { format, id: raw.id, revisions: [], runs: [] };
  // Replay by timestamp without sorting either list. Reordered, detached or
  // duplicated entries must fail rather than being silently repaired.
  while (
    file.revisions.length < raw.revisions.length ||
    file.runs.length < raw.runs.length
  ) {
    const policy = raw.revisions[file.revisions.length];
    const run = raw.runs[file.runs.length];
    if (
      file.revisions.length < raw.revisions.length &&
      (file.runs.length === raw.runs.length ||
        policy?.approvedAt < run?.createdAt)
    ) {
      ensure(policy, "Missing approval record.");
      const checked = await revision(file, policy.policy, policy.approvedAt);
      ensure(
        matches(policy, checked),
        "Approval record or hash does not match its history.",
      );
      file.revisions.push(checked);
    } else {
      ensure(run, "Missing comparison record.");
      const checked = await evaluation(
        file,
        run.candidates,
        run.id,
        run.createdAt,
      );
      ensure(
        matches(run, checked),
        "Comparison or hash does not match the approved policy and evidence.",
      );
      file.runs.push(checked);
    }
  }
  // Only scan raw key tokens after the normalized structure has been bounded.
  uniqueKeys(text);
  checkSize(JSON.stringify(file));
  return file;
}
