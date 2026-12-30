import { strict as assert } from "node:assert";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import type { History } from "../shared/model.ts";
import {
  sampleRepo,
  sampleBranch,
  checkName,
  orderPath,
  type Report,
} from "../shared/pr.ts";
import { discoverRules } from "../shared/discover-rules.ts";
import { assess, validatePolicy } from "../shared/assessment.ts";
import { evaluateOrder } from "../firewall/run.mjs";
import { decide } from "../server/pr-install.ts";
import {
  verifyExample,
  validSnapshot,
  revisions,
  ci,
  jobUrl,
  observations,
  publication,
  recordedJob,
} from "../src/firewall/recording.ts";

const load = (): History =>
  JSON.parse(readFileSync("docs/v4/film/evidence.json", "utf8"));
test("the order example recomputes both verdicts and binds the handler snapshots", async () => {
  const { contract, original, quiet, fixed } = await verifyExample(load());
  assert.equal(contract.reviewer, "Demo reviewer");
  assert.equal(
    contract.decision.checkpoint,
    JSON.parse(readFileSync("docs/provenance/decision.json", "utf8"))
      .checkpoint,
  );
  assert.equal(
    original.observation.trace.errors[0].type,
    "DuplicateOrderError",
  );
  assert.equal(quiet.verdict, "failed");
  assert.equal(fixed.verdict, "verified");
  for (const [r, revision] of [
    [quiet, revisions.quiet],
    [fixed, revisions.fixed],
  ] as const) {
    assert.equal(
      createHash("sha256").update(r.observation.proposal!.after).digest("hex"),
      revision.digest,
    );
    assert.equal(r.observation.retry.status, 200);
    assert.equal(r.observation.trace.errors.length, 0);
  }
  assert.deepEqual(
    quiet.checks.map((c) => c.passed),
    [true, false, false],
  );
  assert.deepEqual(
    fixed.checks.map((c) => c.passed),
    [true, true, true],
  );
});
test("a modified shipment, decision or substituted run cannot show a verdict", async () => {
  const changed = load();
  changed.runs[0].results[1].observation.shipments.pop();
  await assert.rejects(verifyExample(changed));
  const other = load();
  other.contracts[0].reviewer = "Another reviewer";
  await assert.rejects(verifyExample(other));
  const duplicate = load();
  duplicate.runs.push(duplicate.runs[0]);
  await assert.rejects(verifyExample(duplicate));
});

// Exercise the public snapshot with a disposable in-memory policy, without
// inserting an approval, calling GitHub or relying on the developer's database.
function sampleJob(variant: "quiet" | "fixed") {
  const path = "docs/provenance/decision.json";
  const [source] = discoverRules([
    { path, sha: publication, text: readFileSync(path, "utf8") },
  ]);
  const decision = decide(sampleRepo, sampleBranch, source, ci.version, {
    target: { mode: "order", file: orderPath },
    reviewer: ci.reviewer,
    rules: source.rules,
    confirmed: true,
  });
  const job = revisions[variant];
  const evidence = job.observation;
  const report: Report = {
    approval: decision.id,
    checkedAt: job.startedAt,
    pull: {
      number: 1,
      title: "Fix order confirmation on retry",
      url: "https://github.com/" + sampleRepo + "/pull/1",
      base: ci.base,
      head: job.head,
      branch: "df-fix-retry",
      updated: job.startedAt,
    },
    check: {
      name: checkName(decision.id),
      status: "completed",
      conclusion: job.conclusion,
      url: jobUrl(job),
      sha: job.head,
    },
    digest: job.digest,
    assessment: assess(decision.policy, evidence),
    observation: evidence,
  };
  return { decision, report, job };
}

test("both public CI jobs use the source-derived fixture policy and exactly the two recorded handlers", () => {
  for (const variant of ["quiet", "fixed"] as const) {
    const { decision, report, job } = sampleJob(variant);
    assert.equal(decision.id, ci.policyId);
    assert.deepEqual(decision.policy, ci.policy);
    assert.equal(
      createHash("sha256")
        .update(JSON.stringify(decision.policy, null, 2) + "\n")
        .digest("hex"),
      ci.policySha256,
    );
    assert(Date.parse(ci.approvedAt) < Date.parse(job.startedAt));
    assert(Date.parse(job.startedAt) <= Date.parse(job.completedAt));
    assert.equal(job.digest, observations[variant].digest);
    assert.notEqual(job.head, observations[variant].head);
    assert.notEqual(jobUrl(job), jobUrl(observations[variant]));
    assert.equal(recordedJob(report, decision), job);
  }
});

test("a failed CI job is inconclusive until its exact receipt, approval, handler and business result match", () => {
  const { report, decision } = sampleJob("quiet");
  const check = report.check!;
  for (const changes of [
    { check: undefined },
    { observation: undefined },
    { observation: ci.fixed.observation },
    { checkError: "Could not read GitHub" },
    { check: { ...check, conclusion: "success" } },
    { check: { ...check, status: "in_progress" } },
    { check: { ...check, sha: ci.fixed.head } },
    { check: { ...check, name: "Another check" } },
    { check: { ...check, url: jobUrl(observations.quiet) } },
    { digest: ci.fixed.digest },
    { pull: { ...report.pull, base: ci.fixed.head } },
    { pull: { ...report.pull, number: 2 } },
    { approval: "stale" },
    { assessment: { ...report.assessment, results: [] } },
    { assessment: { ...report.assessment, verdict: "incomplete" as const } },
  ]) {
    assert.equal(recordedJob({ ...report, ...changes }, decision), undefined);
  }
  assert.equal(recordedJob(report, { ...decision, version: 2 }), undefined);
  assert.equal(
    recordedJob(report, {
      ...decision,
      policy: { ...decision.policy, rules: decision.policy.rules.slice(1) },
    }),
    undefined,
  );
  assert.equal(
    recordedJob(report, {
      ...decision,
      target: { mode: "json", file: "orders.json" },
    }),
    undefined,
  );
});

test("the CI record must reproduce both results from the approved rule and evidence", () => {
  assert(validSnapshot(ci));
  const swap = structuredClone(ci);
  swap.fixed.observation = swap.quiet.observation;
  assert(!validSnapshot(swap));
  const changed = structuredClone(ci);
  changed.policy.rules[2].value = "2";
  assert(!validSnapshot(changed));
  const incomplete = structuredClone(ci);
  incomplete.quiet.assessment.results.pop();
  assert(!validSnapshot(incomplete));
  const inflated = structuredClone(ci);
  inflated.quiet.passed = 3;
  assert(!validSnapshot(inflated));
  const inconsistent = structuredClone(ci);
  inconsistent.quiet.observation.shipmentCount = 1;
  assert(!validSnapshot(inconsistent));
});

test("the recorded GitHub log excerpts and a fresh SQLite replay agree on every check", async () => {
  const { quiet, fixed } = await verifyExample(load());
  for (const [variant, result] of [
    ["quiet", quiet],
    ["fixed", fixed],
  ] as const) {
    const job = revisions[variant];
    const lines = readFileSync("docs/v6/" + job.run + ".txt", "utf8")
      .trimEnd()
      .split("\n");
    assert(lines[0].endsWith("PR #1 · " + job.head));
    assert(
      lines[1].endsWith(
        "Rule v" +
          ci.version +
          " · " +
          ci.policyId +
          " · base " +
          ci.base +
          " · target " +
          ci.target,
      ),
    );
    const report = JSON.parse(lines[2].slice(lines[2].indexOf("{")));
    assert.equal(report.policySha256, ci.policySha256);
    assert.equal(report.sourceSha256, job.digest);
    assert.deepEqual(report.observation, job.observation);
    assert.deepEqual(report.assessment, job.assessment);
    const replay = await evaluateOrder(
      result.observation.proposal!.after,
      validatePolicy(ci.policy),
    );
    assert.deepEqual(replay.observation, job.observation);
    assert.deepEqual(replay.assessment, job.assessment);
  }
});
