import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { digest, intact } from "../shared/hash.ts";
import type {
  Contract,
  Decision,
  Observation,
  Run,
  Span,
} from "../shared/model.ts";
import {
  assertContract,
  assertHistory,
  assertRun,
  evaluate,
  expectations,
  makeContract,
  makeRun,
} from "../shared/verify.ts";

// Handwritten inputs let these tests vary the ledger, trace and variant label
// independently. The actual SDK and SQLite handler are covered by service.test.ts.
const decision: Decision = {
  source: "sample",
  checkpoint: "abc123abc123",
  title: "Idempotent retries",
  rationale: "A lost acknowledgement must not cause a second shipment.",
  recordedAt: "2026-12-28T12:00:00Z",
};

function approval(previous: Contract | null = null) {
  return makeContract(decision, "  QA  ", "  Review complete  ", previous);
}

function samples(): [Observation, Observation, Observation] {
  const orderId = "ORD-1042";
  const first = { status: 200, receipt: "RCPT-1042" };
  const shipment = { orderId, id: "SHP-001" };
  const span = (
    name: string,
    startMs: number,
    status: Span["status"] = "ok",
  ): Span => ({ name, startMs, durationMs: 0.5, status });
  const trace = (letter: string, ...spans: Span[]): Observation["trace"] => ({
    id: letter.repeat(32),
    startedAt: "2026-12-29T07:00:00Z",
    transaction: "POST /orders/:id/confirm",
    durationMs: 3,
    spans: [span("order.lookup", 0), ...spans],
    errors: [],
  });
  const incident = trace("a", span("receipt.conflict", 1, "error"));
  incident.errors.push({
    eventId: "e".repeat(32),
    traceId: incident.id,
    type: "DuplicateOrderError",
    message: "Order ORD-1042 was already confirmed",
  });
  return [
    {
      variant: "broken",
      orderId,
      first,
      retry: { status: 500, receipt: null },
      shipments: [shipment],
      trace: incident,
    },
    {
      variant: "quiet",
      orderId,
      first,
      retry: { status: 200, receipt: "RCPT-1042-2" },
      shipments: [shipment, { orderId, id: "SHP-002" }],
      trace: trace("b", span("shipment.create", 1), span("receipt.issue", 2)),
    },
    {
      variant: "fixed",
      orderId,
      first,
      retry: { ...first },
      shipments: [shipment],
      trace: trace("c", span("receipt.reuse", 1)),
    },
  ];
}

async function rehash<T extends Run | Contract>(record: T) {
  const { hash, ...data } = record;
  return { ...record, hash: await digest(data) };
}

test("canonical digest matches Node SHA-256 over sorted UTF-8 JSON and preserves array order", async () => {
  const expected = createHash("sha256")
    .update('{"a":[{"a":false,"b":"订单"},null],"z":4}')
    .digest("hex");
  const item = { b: "订单", a: false };
  assert.equal(await digest({ z: 4, a: [item, null] }), expected);
  assert.notEqual(await digest({ a: [null, item], z: 4 }), expected);
  for (const value of [undefined, Infinity, NaN, 1n]) {
    await assert.rejects(digest({ value }), TypeError);
  }
});

test("acceptance checks use outcomes regardless of a misleading implementation label", () => {
  const [broken, quiet, fixed] = samples();
  assert.equal(
    evaluate({ ...fixed, variant: "broken" }, expectations).verdict,
    "verified",
  );
  const result = evaluate({ ...quiet, variant: "fixed" }, expectations);
  assert.equal(result.verdict, "failed");
  assert.deepEqual(
    result.checks.map((c) => [c.id, c.passed]),
    [
      ["status", true],
      ["receipt", false],
      ["shipments", false],
    ],
  );
  assert.equal(evaluate(broken, expectations).verdict, "failed");
});

test("even a success trace cannot rescue a failed business assertion", () => {
  const [, , fixed] = samples();
  for (const changed of [
    { retry: { status: 500, receipt: fixed.first.receipt } },
    { retry: { status: 200, receipt: null } },
    { shipments: [] },
    { shipments: [{ orderId: "ORD-0000", id: "SHP-001" }] },
    {
      shipments: [
        ...fixed.shipments,
        { orderId: fixed.orderId, id: "SHP-002" },
      ],
    },
  ]) {
    const result = evaluate({ ...fixed, ...changed }, expectations);
    assert.equal(result.verdict, "failed");
    assert.equal(result.checks.filter((c) => !c.passed).length, 1);
  }
});

test("passing business checks still need a successful retry trace", () => {
  const [broken, , fixed] = samples();
  const { trace } = fixed;
  for (const change of [
    { spans: [] },
    { spans: trace.spans.filter((s) => s.name !== "receipt.reuse") },
    { id: "" },
    { transaction: "GET /orders/:id" },
    { spans: trace.spans.map((s) => ({ ...s, status: "error" as const })) },
    { errors: broken.trace.errors.map((e) => ({ ...e, traceId: trace.id })) },
  ]) {
    const result = evaluate(
      { ...fixed, trace: { ...trace, ...change } },
      expectations,
    );
    assert.ok(result.checks.every((c) => c.passed));
    assert.equal(result.verdict, "inconclusive");
  }
});

test("approval binds provenance, reviewer and a fixed policy to each previous version", async () => {
  const first = await approval();
  assert.equal(first.reviewer, "QA");
  assert.equal(first.note, "Review complete");
  assert.ok(await intact(first));
  const second = await approval(first);
  assert.equal(second.version, 2);
  assert.equal(second.previous, first.hash);
  await assert.rejects(assertContract(second, null), /stale/i);
  await assert.rejects(makeContract(decision, " ", "", null), /reviewer/i);
  const edited = structuredClone(first);
  edited.decision.rationale = "Changed after review";
  await assert.rejects(assertContract(edited, null), /digest/i);
  const policyChange = structuredClone(first);
  Object.assign(policyChange.expectations, { shipments: 2 });
  await assert.rejects(
    assertContract(await rehash(policyChange), null),
    /policy/i,
  );
});

test("prior evidence remains verifiable against its own approval, never a replacement", async () => {
  const first = await approval();
  const run = await makeRun(samples(), first);
  const second = await approval(first);
  assert.deepEqual(
    run.results.map((r) => r.verdict),
    ["failed", "failed", "verified"],
  );
  await assertHistory({ contracts: [first, second], runs: [run] });
  await assert.rejects(assertRun(run, second), /stale/i);
  await assert.rejects(
    assertHistory({ contracts: [], runs: [run] }),
    /missing contract/i,
  );
  await assert.rejects(assertRun({ ...run, id: "changed" }, first), /digest/i);
});

test("recomputing the digest cannot turn an incorrect verdict or check into valid evidence", async () => {
  const contract = await approval();
  const original = await makeRun(samples(), contract);
  const edited = structuredClone(original);
  edited.results[1]!.verdict = "verified";
  const falseVerdict = await rehash(edited);
  assert.ok(await intact(falseVerdict));
  await assert.rejects(assertRun(falseVerdict, contract), /verdict/i);
  const wrongCheck = structuredClone(original);
  wrongCheck.results[2]!.checks[0]!.actual = "HTTP 404";
  await assert.rejects(
    assertRun(await rehash(wrongCheck), contract),
    /verdict/i,
  );
});

test("the comparison rejects mislabeled variants, missing cases and mismatched initial receipts", async () => {
  const contract = await approval();
  const [broken, quiet, fixed] = samples();
  await assert.rejects(makeRun([broken, quiet], contract), /incomplete/i);
  await assert.rejects(makeRun([broken, fixed, quiet], contract), /inputs/i);
  await assert.rejects(
    makeRun([broken, { ...quiet, variant: "fixed" }, fixed], contract),
    /inputs/i,
  );
  await assert.rejects(
    makeRun(
      [broken, quiet, { ...fixed, first: { status: 200, receipt: "other" } }],
      contract,
    ),
    /inputs/i,
  );
});

test("comparison requires distinct trace IDs and matching incident evidence", async () => {
  const contract = await approval();
  const [broken, quiet, fixed] = samples();
  quiet.trace.id = fixed.trace.id;
  await assert.rejects(
    makeRun([broken, quiet, fixed], contract),
    /trace reused/i,
  );
  const fresh = samples();
  fresh[0].trace.errors[0]!.traceId = fresh[1].trace.id;
  await assert.rejects(makeRun(fresh, contract), /unrelated error/i);
});

test("missing trace objects are invalid evidence even with passing business checks", async () => {
  const observations = samples();
  Object.assign(observations[2], { trace: null });
  assert.throws(
    () => evaluate(observations[2], expectations),
    /malformed trace/i,
  );
  await assert.rejects(
    makeRun(observations, await approval()),
    /malformed trace/i,
  );
  const contract = await approval();
  const run = await makeRun(samples(), contract);
  Object.assign(run.results[0]!.observation, { trace: null });
  await assert.rejects(
    assertRun(await rehash(run), contract),
    /malformed trace/i,
  );
});

test("contradictory or out-of-order spans cannot confirm receipt reuse", () => {
  const [, quiet, fixed] = samples();
  const [lookup, reuse] = fixed.trace.spans as [Span, Span];
  for (const spans of [
    [reuse],
    [reuse, lookup],
    [lookup, reuse, quiet.trace.spans[1]!],
    [lookup, { ...reuse, startMs: 0.25 }],
    [lookup, { ...reuse, durationMs: 3 }],
    [{ ...lookup, startMs: -1 }, reuse],
    [lookup, { ...reuse, durationMs: -1 }],
    [lookup, { ...reuse, durationMs: NaN }],
  ]) {
    const result = evaluate(
      { ...fixed, trace: { ...fixed.trace, spans } },
      expectations,
    );
    assert.equal(result.verdict, "inconclusive");
    assert.ok(result.checks.every((check) => check.passed));
  }
});

test("an invalid trace ID or clock cannot confirm a repair or enter the ledger", async () => {
  const contract = await approval();
  for (const fields of [
    { id: "" },
    { id: "0".repeat(32) },
    { durationMs: 0 },
    { durationMs: -1 },
  ]) {
    const observations = samples();
    Object.assign(observations[2].trace, fields);
    assert.equal(
      evaluate(observations[2], expectations).verdict,
      "inconclusive",
    );
    await assert.rejects(makeRun(observations, contract), /invalid trace/i);
  }
});

test("a baseline needs a real error identifier and the linked duplicate-order incident", async () => {
  const contract = await approval();
  const noError = samples();
  noError[0].trace.errors = [];
  await assert.rejects(makeRun(noError, contract), /missing baseline/i);
  const otherError = samples();
  otherError[0].trace.errors[0]!.type = "OtherError";
  await assert.rejects(makeRun(otherError, contract), /missing baseline/i);
  const noEventId = samples();
  noEventId[0].trace.errors[0]!.eventId = "";
  await assert.rejects(makeRun(noEventId, contract), /incomplete incident/i);
  const noTraceId = samples();
  noTraceId[0].trace.id = "";
  await assert.rejects(makeRun(noTraceId, contract), /invalid trace/i);
});

test("history validation rejects repeated replay IDs across contract versions", async () => {
  const first = await approval();
  const second = await approval(first);
  const run = await makeRun(samples(), first);
  const other = await makeRun(samples(), second);
  const duplicate = await rehash({ ...other, id: run.id });
  await assert.rejects(
    assertHistory({ contracts: [first, second], runs: [run, duplicate] }),
    /duplicate replay/i,
  );
});
