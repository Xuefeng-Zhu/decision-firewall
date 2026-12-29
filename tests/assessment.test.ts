import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempDisposableSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  approve,
  evaluate as runComparison,
  readCase,
} from "../shared/cases.ts";
import {
  assess,
  isPathSegment,
  parseEvidence,
  validatePolicy,
  type Rule,
  type Policy,
} from "../shared/assessment.ts";

const file = (kind: string) =>
  fileURLToPath(
    new URL("../fixtures/review-" + kind + ".json", import.meta.url),
  );
const read = (kind: string) => parseEvidence(readFileSync(file(kind), "utf8"));
const approved = validatePolicy(read("policy"));
const fixed = read("fixed");
const quiet = read("quiet");

function evaluate(
  op: Rule["op"],
  value: string,
  data: Record<string, unknown>,
  path = "actual",
) {
  const policy: Policy = { ...approved, rules: [{ op, path, value }] };
  return assess(policy, data).results[0];
}

test("two successful responses produce different independent business verdicts", () => {
  const bad = assess(approved, quiet);
  assert.equal(bad.verdict, "failed");
  assert.deepEqual(
    bad.results.map((r) => [r.status, r.expected, r.actual]),
    [
      ["pass", "200", "200"],
      ["fail", '"hold-01"', '"hold-02"'],
      ["fail", "1", "2"],
      ["fail", "30", "60"],
    ],
  );
  assert.equal(assess(approved, fixed).verdict, "passed");
  assert.equal(
    assess(approved, { ...quiet, verdict: "passed", approved: true }).verdict,
    "failed",
  );
  assert.deepEqual(approved, read("policy"));
  assert.deepEqual(fixed, read("fixed"));
});

test("missing evidence cannot pass, and a definitive failure takes precedence", () => {
  assert.equal(assess(approved, {}).verdict, "incomplete");
  assert.equal(
    assess(approved, { ...fixed, original: {} }).verdict,
    "incomplete",
  );
  assert.equal(assess(approved, { ...quiet, original: {} }).verdict, "failed");
  assert.equal(evaluate("same", "original", {}).status, "missing");
  assert.equal(evaluate("same", "original", { actual: "x" }).status, "missing");
  assert.equal(
    evaluate("same", "original", { original: null, actual: null }).status,
    "fail",
  );
  assert.equal(
    evaluate("same", "original", { original: "2", actual: 2 }).status,
    "fail",
  );
  assert.equal(
    evaluate("same", "original", { original: false, actual: false }).status,
    "pass",
  );
  assert.equal(evaluate("exists", "", {}).status, "missing");
  assert.equal(evaluate("exists", "", { actual: null }).status, "fail");
  for (const actual of [false, 0, "", [], {}])
    assert.equal(evaluate("exists", "", { actual }).status, "pass");
});

test("only exact scalar values pass equality with explicit null and string support", () => {
  for (const actual of [
    true,
    false,
    null,
    0,
    -1.25,
    "",
    "true",
    "200",
    "x",
    "  x  ",
  ]) {
    assert.equal(
      evaluate("eq", JSON.stringify(actual), { actual }).status,
      "pass",
    );
  }
  assert.equal(evaluate("eq", "ok", { actual: "ok" }).status, "pass");
  assert.equal(evaluate("eq", "null", {}).status, "missing");
  assert.equal(evaluate("eq", "200", { actual: "200" }).status, "fail");
  assert.equal(evaluate("eq", "false", { actual: 0 }).status, "fail");
  assert.equal(evaluate("eq", "2e1", { actual: 20 }).status, "pass");
});

test("array indexes, field comparisons, thresholds and counts cannot coerce values", () => {
  assert.equal(evaluate("eq", "30", fixed, "holds.0.amount").status, "pass");
  assert.equal(
    evaluate("same", "original.reservationId", fixed, "holds.0.id").status,
    "pass",
  );
  assert.equal(evaluate("exists", "", fixed, "holds.2").status, "missing");
  assert.equal(evaluate("eq", "1", fixed, "holds.length").status, "missing");
  assert.equal(evaluate("count", "0", { actual: [] }).status, "pass");
  assert.equal(evaluate("count", "0", { actual: "" }).status, "fail");
  assert.equal(
    evaluate("count", "2", { actual: { length: 2 } }).status,
    "fail",
  );
  assert.equal(evaluate("lte", "2.5", { actual: 2.5 }).status, "pass");
  assert.equal(evaluate("gte", "-1", { actual: -2 }).status, "fail");
  assert.equal(evaluate("gte", "1", { actual: 1 }).status, "pass");
  assert.equal(evaluate("lte", "2", { actual: "1" }).status, "fail");
});

test("policy validation rejects malformed, unsupported and self-referential rules", () => {
  for (const key of ["$id", "0", "12", "order-id", "_first"])
    assert.ok(isPathSegment(key));
  for (const key of ["012", "-1", "1a", "nested.path", "constructor"])
    assert.ok(!isPathSegment(key));
  for (const candidate of [
    null,
    [],
    {},
    { ...approved, name: " " },
    { ...approved, service: "" },
    { ...approved, reviewer: 2 },
    { ...approved, rationale: "" },
    { ...approved, source: "z".repeat(501) },
    { ...approved, typo: "" },
    { ...approved, rules: [] },
    { ...approved, rules: Array(25).fill(approved.rules[0]) },
  ])
    assert.throws(() => validatePolicy(candidate));
  const { source, ...optional } = approved;
  assert.equal(validatePolicy(optional).source, "");
  const rule = { op: "eq", path: "amount", value: "1" };
  for (const change of [
    { op: "unsupported" },
    { op: "count", value: "-1" },
    { op: "count", value: "2.5" },
    { op: "exists" },
    { op: "same", value: "amount" },
    { op: "same", value: "a.constructor" },
    { op: "lte", value: "Infinity" },
    { op: "gte", value: "0x11" },
    { value: 1 },
    { value: "[]" },
    { value: "{}" },
    { value: '"oops' },
    { value: "1e500" },
    { value: "a".repeat(501) },
    { extra: true },
    ...[
      "",
      ".",
      "a..b",
      "b.",
      "[0]",
      "foo.01",
      "x.__proto__",
      "foo.prototype",
      "x.1.2*",
      "a.".repeat(32) + "b",
    ].map((path) => ({ path })),
  ])
    assert.throws(
      () =>
        assess({ ...approved, rules: [{ ...rule, ...change }] as Rule[] }, {}),
      /Rule 1/,
    );
});

test("evidence guards reject malformed, ambiguous and excessive input", () => {
  for (const text of [
    "",
    "[]",
    "null",
    "true",
    '{"a":1,}',
    '{"a":1,"a":2}',
    String.raw`{"a":1,"\u0061":2}`,
    '{"n":1e400}',
    '{"n":9007199254740993}',
    '{"value":{"constructor":{}}}',
  ])
    assert.throws(() => parseEvidence(text));
  const ordinary = {
    x: '", "x": "{}",',
    nested: [{ x: "ok" }, { x: "also ok" }],
  };
  assert.deepEqual(parseEvidence(JSON.stringify(ordinary)), ordinary);
  const exact = '{"x":"' + "x".repeat(512 * 1024 - 8) + '"}';
  assert.equal(typeof parseEvidence(exact).x, "string");
  assert.throws(() => parseEvidence(exact + " "), /512/);
  const expanded =
    '{"values":[' +
    "1e-6,".repeat(45000) +
    '0],"extra":"' +
    "x".repeat(125000) +
    '"}';
  assert.throws(() => parseEvidence(expanded), /Normalized JSON exceeds 512/);
  assert.throws(
    () => parseEvidence(JSON.stringify({ x: "你".repeat(180000) })),
    /512/,
  );
  assert.throws(
    () => parseEvidence('{"x":' + "[".repeat(32) + "1" + "]".repeat(32) + "}"),
    /32/,
  );
  assert.throws(
    () => parseEvidence(JSON.stringify({ x: Array(50000).fill(1) })),
    /50,000/,
  );
  assert.throws(
    () => assess(approved, { ...fixed, unexpected: undefined }),
    /plain JSON/,
  );
});

function cli(...args: string[]) {
  const p = spawnSync(
    process.execPath,
    ["--import", "tsx", "scripts/check-review.ts", ...args],
    { encoding: "utf8", maxBuffer: 6 * 1024 * 1024 },
  );
  assert.ok(!p.error, p.error?.message);
  return p;
}

test("CLI returns machine-readable outcomes, including partial and malformed inputs", () => {
  const run = (...args: string[]) => {
    const p = cli(...args);
    return { code: p.status, body: JSON.parse(p.stdout) };
  };
  const policy = file("policy");
  const pass = run(policy, file("fixed"));
  assert.equal(pass.code, 0);
  assert.equal(pass.body.verdict, "passed");
  const batch = run(policy, file("fixed"), file("quiet"));
  assert.equal(batch.code, 1);
  assert.equal(batch.body.verdict, "failed");
  assert.deepEqual(
    batch.body.assessments.map((r: { verdict: string }) => r.verdict),
    ["passed", "failed"],
  );
  const tmp = mkdtempDisposableSync(join(tmpdir(), "decision-firewall-test-"));
  try {
    const evidence = join(tmp.path, "evidence.json");
    writeFileSync(evidence, "{}");
    const incomplete = run(policy, evidence);
    assert.equal(incomplete.code, 2);
    assert.equal(incomplete.body.verdict, "incomplete");
    writeFileSync(evidence, "invalid");
    const invalid = run(policy, evidence);
    assert.equal(invalid.code, 2);
    assert.equal(invalid.body.verdict, "invalid");
    assert.equal(run(evidence, file("fixed")).code, 2);
  } finally {
    tmp.remove();
  }
});

test("review CLI appends exactly one run against the latest approval and preserves the complete history", async () => {
  const first = await approve({
    ...approved,
    rules: [{ path: "credits.held", op: "eq", value: "60" }],
  });
  const older = await runComparison(first, [
    { label: "Prior comparison", evidence: fixed },
  ]);
  assert.equal(older.runs[0].candidates[0].assessment.verdict, "failed");
  const review = await approve(approved, older);
  const tmp = mkdtempDisposableSync(
    join(tmpdir(), "decision-firewall-review-"),
  );
  try {
    const source = join(tmp.path, "exported-review.json");
    const partial = join(tmp.path, "partial.json");
    writeFileSync(source, JSON.stringify(review));
    writeFileSync(partial, "{}");
    for (const { files, code, verdicts } of [
      { files: [file("fixed")], code: 0, verdicts: ["passed"] },
      {
        files: [file("quiet"), file("fixed")],
        code: 1,
        verdicts: ["failed", "passed"],
      },
      { files: [partial], code: 2, verdicts: ["incomplete"] },
    ]) {
      const result = cli("--review", source, ...files);
      assert.equal(result.status, code, result.stderr);
      assert.match(
        result.stderr,
        new RegExp(
          "Policy v2 · run 2 · " + verdicts[0] + " \\(exit " + code + "\\)",
        ),
      );
      assert.match(
        result.stderr,
        /0 passed · 1 failed · 2 incomplete or invalid/,
      );
      const checked = await readCase(result.stdout);
      assert.equal(result.stdout, JSON.stringify(checked));
      assert.equal(checked.id, review.id);
      assert.deepEqual(checked.revisions, review.revisions);
      assert.deepEqual(checked.runs.slice(0, -1), review.runs);
      const run = checked.runs.at(-1)!;
      assert.equal(run.revision, review.revisions[1].hash);
      assert.deepEqual(
        run.candidates.map((c) => c.assessment.verdict),
        verdicts,
      );
      assert.deepEqual(
        run.candidates.map((c) => c.label),
        files.map((f) => basename(f)),
      );
    }
    assert.equal(readFileSync(source, "utf8"), JSON.stringify(review));
  } finally {
    tmp.remove();
  }
});

test("review CLI emits no report for malformed evidence, invalid history, or ambiguous labels", async () => {
  const tmp = mkdtempDisposableSync(
    join(tmpdir(), "decision-firewall-invalid-"),
  );
  try {
    const source = join(tmp.path, "exported-review.json");
    const bad = join(tmp.path, "invalid.json");
    const duplicate = join(tmp.path, "REVIEW-FIXED.JSON");
    const review = await approve(approved);
    writeFileSync(source, JSON.stringify(review));
    writeFileSync(bad, "invalid");
    writeFileSync(duplicate, JSON.stringify(fixed));
    for (const args of [
      [source],
      [source, ...Array<string>(7).fill(file("fixed"))],
      [source, file("fixed"), duplicate],
      [source, file("fixed"), bad],
      [file("policy"), file("fixed")],
    ]) {
      const result = cli("--review", ...args);
      assert.equal(result.status, 2);
      assert.equal(result.stdout, "");
      assert.match(result.stderr, /Invalid review input \(exit 2\)/);
    }
    review.revisions[0].policy.reviewer = "changed";
    writeFileSync(source, JSON.stringify(review));
    const result = cli("--review", source, file("fixed"));
    assert.equal(result.status, 2);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /hash does not match/);
  } finally {
    tmp.remove();
  }
});
