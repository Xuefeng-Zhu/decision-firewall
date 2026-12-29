import assert from "node:assert/strict";
import { test } from "node:test";
import type { Policy } from "../shared/assessment.ts";
import { approve, evaluate, readCase, type CaseFile } from "../shared/cases.ts";
import { digest } from "../shared/hash.ts";
import { listCases, removeCase, saveCase } from "../src/case-store.ts";

const policy: Policy = {
  name: "Retry once",
  service: "shipments",
  source: "ADR-004",
  rationale: "A retry must never dispatch a second package.",
  reviewer: "Reviewer",
  rules: [{ path: "dispatch.count", op: "eq", value: "1" }],
};
const quiet = { label: "Quiet", evidence: { dispatch: { count: 2 } } };
const repaired = { label: "Fixed", evidence: { dispatch: { count: 1 } } };

test("a portable review preserves the inputs and policy of each comparison", async () => {
  const draft = structuredClone(policy);
  const first = await approve(draft);
  draft.rules[0].value = "2";
  assert.deepEqual(first.revisions[0].policy, policy);
  assert.equal(first.revisions[0].previous, null);
  assert.deepEqual(await readCase(JSON.stringify(first)), first);

  const copy = structuredClone(repaired);
  const run = await evaluate(first, [
    { ...quiet, label: "  Quiet " },
    copy,
    { label: "Missing", evidence: {} },
  ]);
  copy.evidence.dispatch.count = 3;
  assert.equal(first.runs.length, 0);
  assert.equal(run.runs[0].revision, first.revisions[0].hash);
  assert.deepEqual(
    run.runs[0].candidates.map((c) => [c.label, c.assessment.verdict]),
    [
      ["Quiet", "failed"],
      ["Fixed", "passed"],
      ["Missing", "incomplete"],
    ],
  );
  assert.deepEqual(run.runs[0].candidates[1].evidence, repaired.evidence);

  const revised = await approve(
    {
      ...policy,
      rules: [...policy.rules, { path: "receipt", op: "exists", value: "" }],
    },
    run,
  );
  const final = await evaluate(revised, [repaired]);
  assert.equal(final.id, first.id);
  assert.equal(final.revisions[1].version, 2);
  assert.equal(final.revisions[1].previous, first.revisions[0].hash);
  assert.equal(final.runs[1].revision, final.revisions[1].hash);
  assert.equal(final.runs[1].candidates[0].assessment.verdict, "incomplete");
  assert.deepEqual(final.runs[0], run.runs[0]);
  assert.equal(run.revisions.length, 1);
  assert.equal(revised.runs.length, 1);
  const formatted = JSON.stringify(
    final,
    (_, value) =>
      value && typeof value === "object" && !Array.isArray(value)
        ? Object.fromEntries(Object.entries(value).reverse())
        : value,
    2,
  );
  assert.deepEqual(await readCase(formatted), final);
  final.runs[0].candidates[1].evidence.dispatch = null;
  assert.deepEqual(run.runs[0].candidates[1].evidence, repaired.evidence);
});

test("a recomputed checksum cannot substitute for independent assessment", async () => {
  const file = await evaluate(await approve(policy), [quiet]);
  const { hash, ...entry } = file.runs[0];
  const checksum = () =>
    digest({
      format: file.format,
      caseId: file.id,
      previousRun: null,
      entry,
    });
  assert.equal(await checksum(), hash);
  entry.candidates[0].assessment.verdict = "passed";
  file.runs[0].hash = await checksum();
  await assert.rejects(readCase(JSON.stringify(file)), /Comparison/);
  await assert.rejects(approve(policy, file), /Comparison/);
  await assert.rejects(evaluate(file, [repaired]), /Comparison/);
});

test("rejects disconnected, reordered or altered review history", async () => {
  const initial = await evaluate(await approve(policy), [quiet]);
  const file = await evaluate(await approve(policy, initial), [repaired]);
  const changes: ((c: CaseFile) => unknown)[] = [
    (c) => (c.id = crypto.randomUUID()),
    (c) => (c.revisions[1].policy.reviewer = "Different reviewer"),
    (c) => (c.revisions[0].approvedAt = "2024-02-31T14:30:00.000Z"),
    (c) => c.revisions[1].version++,
    (c) => (c.revisions[1].previous = null),
    (c) => c.revisions.reverse(),
    (c) => c.runs.reverse(),
    (c) => c.runs.shift(),
    (c) => (c.runs[1].id = c.runs[0].id),
    (c) => (c.runs[1].revision = c.revisions[0].hash),
    (c) => (c.runs[1].createdAt = c.revisions[1].approvedAt),
    (c) => (c.runs[1].candidates[0].assessment.results[0].actual = "2"),
    (c) => (c.runs[1].candidates[0].evidence.unchecked = "extra"),
    (c) => (c.runs[1].hash = c.runs[0].hash),
    (c) => Object.assign(c.runs[0], { extra: true }),
  ];
  for (const change of changes) {
    const altered = structuredClone(file);
    change(altered);
    await assert.rejects(readCase(JSON.stringify(altered)), String(change));
  }
});

test("rejects ambiguous JSON, malformed collections and unsupported formats", async () => {
  const file = await evaluate(await approve(policy), [quiet]);
  const ambiguous = JSON.stringify(file).replace(
    '"count":2',
    '"co\\u0075nt":1,"count":2',
  );
  await assert.rejects(readCase(ambiguous), /duplicate/);
  await assert.rejects(readCase("{"), /valid/);
  for (const raw of [
    null,
    {},
    { ...file, format: "decision-firewall/2" },
    { ...file, extra: 1 },
    { ...file, revisions: [] },
    { ...file, revisions: [null] },
    { ...file, runs: [null] },
    { ...file, revisions: Array(101).fill(file.revisions[0]) },
    { ...file, runs: Array(501).fill(file.runs[0]) },
  ])
    await assert.rejects(readCase(JSON.stringify(raw)));
});

test("comparisons require bounded, distinct labels and JSON object evidence", async () => {
  const file = await approve(policy);
  await assert.rejects(evaluate(file, []), /1 to 6/);
  await assert.rejects(evaluate(file, Array(7).fill(quiet)), /1 to 6/);
  await assert.rejects(
    evaluate(file, [quiet, { ...repaired, label: " QUIET " }]),
    /distinct/,
  );
  for (const label of [" ", "x".repeat(81)]) {
    await assert.rejects(evaluate(file, [{ ...quiet, label }]), /label/);
  }
  for (const value of [Infinity, NaN, undefined]) {
    await assert.rejects(
      evaluate(file, [{ label: "Invalid", evidence: { value } }]),
    );
  }
  await assert.rejects(
    evaluate(file, [
      { label: "Large", evidence: { text: "界".repeat(180000) } },
    ]),
    /512 KiB/,
  );
});

test("byte limits apply to both imports and accumulated evidence before export", async () => {
  await assert.rejects(readCase("界".repeat(1800000)), /5 MiB/);
  const candidates = Array.from({ length: 6 }, (_, index) => ({
    label: String(index),
    evidence: { blob: "a".repeat(450000) },
  }));
  const saved = await evaluate(await approve(policy), candidates);
  await assert.rejects(evaluate(saved, candidates), /5 MiB/);
  assert.equal((await readCase(JSON.stringify(saved))).runs.length, 1);
});

test("unavailable storage and replacement attempts never return a false success", async () => {
  const original = await approve(policy);
  const changed = await evaluate(original, [quiet]);
  await assert.rejects(saveCase(original, changed), /Only new/);
  await assert.rejects(saveCase(await approve(policy), original), /Only new/);
  if (!globalThis.indexedDB) {
    await assert.rejects(listCases(), /storage is unavailable/);
    await assert.rejects(saveCase(original), /storage is unavailable/);
    await assert.rejects(removeCase(original), /storage is unavailable/);
  }
});
