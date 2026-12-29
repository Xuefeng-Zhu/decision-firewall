import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { evaluateOrder } from "../firewall/run.mjs";
import { listProposals } from "../server/proposals.ts";
import type { Policy } from "../shared/assessment.ts";

const approved: Policy = {
  name: "One shipment per order",
  service: "Orders",
  reviewer: "Test reviewer",
  source: "decisions/fulfillment.md",
  rationale: "Never send an order twice after a lost response.",
  rules: [
    { path: "retry.status", op: "eq", value: "200" },
    { path: "retry.receipt", op: "same", value: "first.receipt" },
    { path: "shipments", op: "count", value: "1" },
  ],
};
const [broken, quiet, fixed] = listProposals();

test("a lost response and an actual retry expose a duplicate shipment despite HTTP 200", async () => {
  const cases = await Promise.all(
    [broken, quiet, fixed].map(({ after }) => evaluateOrder(after, approved)),
  );
  assert.deepEqual(
    cases.map((r) => r.assessment.verdict),
    ["failed", "failed", "passed"],
  );
  assert.deepEqual(
    cases.map((r) => r.assessment.results.map((row) => row.actual)),
    [
      ["500", "null", "1"],
      ["200", '"RCPT-1042-2"', "2"],
      ["200", '"RCPT-1042"', "1"],
    ],
  );
  assert.deepEqual(cases[1].observation?.shipments, [
    { id: 1, orderId: "ORD-1042", receipt: "RCPT-1042" },
    { id: 2, orderId: "ORD-1042", receipt: "RCPT-1042-2" },
  ]);
  assert.deepEqual(
    (await evaluateOrder(quiet.after, approved)).observation,
    cases[1].observation,
  );
});

test("approved rules determine the verdict independently of the reviewed source list", async () => {
  const statusOnly = { ...approved, rules: [approved.rules[0]] };
  assert.equal(
    (await evaluateOrder(quiet.after, statusOnly)).assessment.verdict,
    "passed",
  );
  const missing = {
    ...approved,
    rules: [{ ...approved.rules[0], path: "delivery.confirmations" }],
  };
  assert.equal(
    (await evaluateOrder(fixed.after, missing)).assessment.verdict,
    "incomplete",
  );
  await assert.rejects(
    evaluateOrder(fixed.after, { ...approved, reviewer: "" }),
    /Reviewer/,
  );
  await assert.rejects(
    evaluateOrder(fixed.after, { ...approved, rules: [] }),
    /rules/,
  );
});

test("an unreviewed handler is never imported, even when the requested policy looks valid", async () => {
  const unknown = await evaluateOrder(
    'throw new Error("unknown source loaded");',
    approved,
  );
  assert.equal(unknown.observation, null);
  assert.deepEqual(unknown.assessment, { verdict: "incomplete", results: [] });
  assert.match(unknown.reason!, /No code ran/);
});

function cliFixture(t: TestContext, contract: Policy) {
  const dir = mkdtempSync(join(tmpdir(), "df-check-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cli = fileURLToPath(new URL("../firewall/run.mjs", import.meta.url));
  const head = "a".repeat(40);
  const policy = JSON.stringify(contract);
  writeFileSync(join(dir, "rules.json"), policy);
  const run = (file = "handler.mjs", ...args: string[]) => {
    const result = spawnSync(
      process.execPath,
      [cli, "rules.json", file, ...args],
      {
        cwd: dir,
        encoding: "utf8",
        env: {
          DF_HEAD_SHA: head,
          GITHUB_STEP_SUMMARY: join(dir, "summary.md"),
        },
      },
    );
    assert.ifError(result.error);
    assert.ok(result.stdout, result.stderr);
    return { code: result.status, json: JSON.parse(result.stdout) };
  };
  return { dir, run, head, policy };
}

test("Node 24 CI emits the tested source and policy digests, PR head, evidence table and blocking exit codes", async (t) => {
  const { dir, run, head, policy } = cliFixture(t, approved);
  for (const { after, resultHash, variant } of [quiet, fixed]) {
    writeFileSync(join(dir, "handler.mjs"), after);
    const { code, json } = run();
    assert.equal(code, variant === "quiet" ? 1 : 0);
    assert.equal(json.sourceSha256, resultHash);
    assert.equal(
      json.policySha256,
      createHash("sha256").update(policy).digest("hex"),
    );
    assert.deepEqual(
      json.assessment,
      (await evaluateOrder(after, approved)).assessment,
    );
  }
  const summary = readFileSync(join(dir, "summary.md"), "utf8");
  assert.ok(summary.includes(head));
  assert.match(summary, /shipments \(count\) \| 1 \| 2 \| fail/);
  assert.match(summary, /shipments \(count\) \| 1 \| 1 \| pass/);
  writeFileSync(join(dir, "handler.mjs"), "\ufeff" + fixed.after);
  assert.equal(run().code, 2);
  writeFileSync(join(dir, "handler.mjs"), fixed.after);
  symlinkSync("handler.mjs", join(dir, "link.mjs"));
  assert.equal(run("link.mjs").code, 2);
  writeFileSync(
    join(dir, "rules.json"),
    '{"reviewer":"first",' + policy.slice(1),
  );
  const invalid = run();
  assert.equal(invalid.code, 2);
  assert.equal(invalid.json.observation, null);
  assert.equal(invalid.json.assessment.verdict, "incomplete");
});

test("JSON mode checks PR values without implying a runtime replay", (t) => {
  const { dir, run } = cliFixture(t, {
    ...approved,
    name: "Membership credit limit",
    rules: [{ path: "credits.max", op: "lte", value: "30" }],
  });
  const inspect = (source: string) => {
    writeFileSync(join(dir, "limits.json"), source);
    return run("limits.json", "json");
  };
  const ok = inspect('{"credits":{"max":30},"other":"unrelated value"}');
  assert.equal(ok.code, 0);
  assert.equal(ok.json.evidenceType, "json");
  assert.doesNotMatch(JSON.stringify(ok.json), /unrelated value/);
  const changed = inspect('{"credits":{"max":60}}');
  assert.equal(changed.code, 1);
  assert.equal(changed.json.assessment.results[0].actual, "60");
  assert.equal(inspect("{}").code, 2);
  assert.equal(inspect('{"credits":{"max":1,"max":2}}').code, 2);
  assert.equal(inspect(fixed.after).code, 2);
  assert.equal(inspect('{"credits":{"max":"too | high <b>"}}').code, 1);
  assert.equal(run("limits.json", "unexpected").code, 2);
  const summary = readFileSync(join(dir, "summary.md"), "utf8");
  assert.match(summary, /JSON configuration check/);
  assert.match(summary, /No service behavior was tested/);
  assert.match(summary, /credits.max \(lte\) \| ≤ 30 \| 60 \| fail/);
  assert.doesNotMatch(summary, /too \| high|<b>|unrelated value/);
});

test("pending workflow records shipment rows without passing any business check", (t) => {
  const { dir } = cliFixture(t, approved);
  const file = join(dir, "source.mjs");
  for (const handler of [quiet, fixed]) {
    writeFileSync(file, handler.after);
    const result = spawnSync(
      process.execPath,
      ["firewall/run.mjs", "--observe-order", file],
      { encoding: "utf8" },
    );
    assert.equal(result.status, 2);
    const report = JSON.parse(result.stdout);
    assert.deepEqual(report.assessment, { verdict: "incomplete", results: [] });
    assert.equal(report.observation.shipmentCount, handler === quiet ? 2 : 1);
  }
});
