import ci from "../../docs/v6/ci.json";
import { assess, validatePolicy } from "../../shared/assessment";
import { referenceRun } from "../../hosted/reference";
import type { History } from "../../shared/model";
import {
  checkName,
  orderPath,
  orderRules,
  sampleBranch,
  sampleRepo,
  type Decision,
  type Report,
} from "../../shared/pr";
import { assertHistory, evaluate } from "../../shared/verify";

// The first two PR jobs observed these handlers before a policy was installed.
// Keep their history separate from the approved checks on later revisions.
export const observations = {
  quiet: {
    head: "6294ca816ded50a2347354975f48fdd179589a3b",
    digest: "b2e9eac3a5f4e8f4274df5ec2af759eb8e126ac4967fb8d95ff22f4e3c15fa9a",
    run: "52628586475",
    job: "162860890291",
  },
  fixed: {
    head: "ea69b1d88353dd04686c840820074108fea62aa2",
    digest: "6b242a5db998d4d63f0b7f3fbc37f8cdcb881a5c6b3ba147f80e44089177e38d",
    run: "52628810533",
    job: "162861632033",
  },
};
export const publication = "4727a4281cde24a0b78feed25bdd01a3dddb41dc";
export const source =
  "https://github.com/" +
  sampleRepo +
  "/blob/" +
  publication +
  "/docs/provenance/decision.json#L4";
export const policyUrl =
  "https://github.com/" +
  sampleRepo +
  "/blob/" +
  ci.base +
  "/.decision-firewall/policy.json";
export const revisions = { quiet: ci.quiet, fixed: ci.fixed };
export { ci };
export const jobUrl = (job: { run: string; job: string }) =>
  "https://github.com/" +
  sampleRepo +
  "/actions/runs/" +
  job.run +
  "/job/" +
  job.job;

const variants = ["quiet", "fixed"] as const;
const commit = /^[0-9a-f]{40}$/;
const numeric = /^[1-9]\d+$/;
// The approved PR and browser replay have distinct evidence formats. Re-run
// the PR policy on the saved Actions observations before showing any counts.
export function validSnapshot(snapshot: typeof ci) {
  try {
    const policy = validatePolicy(snapshot.policy);
    if (
      snapshot.version !== 1 ||
      !/^[0-9a-f]{64}$/.test(snapshot.policyId) ||
      !/^[0-9a-f]{64}$/.test(snapshot.policySha256) ||
      snapshot.branch !== sampleBranch ||
      snapshot.target !== orderPath ||
      policy.service !== sampleRepo ||
      policy.reviewer !== snapshot.reviewer ||
      policy.source !== source ||
      JSON.stringify(policy.rules) !== JSON.stringify(orderRules) ||
      !commit.test(snapshot.base) ||
      snapshot.quiet.head === snapshot.fixed.head ||
      snapshot.quiet.run === snapshot.fixed.run ||
      snapshot.quiet.job === snapshot.fixed.job
    )
      return false;
    return variants.every((k) => {
      const job = snapshot[k];
      const evaluation = assess(policy, job.observation);
      return (
        commit.test(job.head) &&
        job.head !== observations[k].head &&
        numeric.test(job.run) &&
        numeric.test(job.job) &&
        job.run !== observations[k].run &&
        job.job !== observations[k].job &&
        job.digest === observations[k].digest &&
        job.observation.shipmentCount === job.observation.shipments.length &&
        job.passed ===
          evaluation.results.filter((r) => r.status === "pass").length &&
        JSON.stringify(evaluation) === JSON.stringify(job.assessment) &&
        evaluation.verdict === (k === "quiet" ? "failed" : "passed") &&
        job.conclusion === (k === "quiet" ? "failure" : "success")
      );
    });
  } catch {
    return false;
  }
}
const checked = validSnapshot(ci);

// A job conclusion on its own cannot say which assertions ran. Match the
// recorded job, immutable policy, exact handler and independent local result.
export function recordedJob(report: Report, decision: Decision) {
  const check = report.check;
  const { pull, assessment } = report;
  const k = variants.find((v) => revisions[v].head === pull.head);
  if (
    !k ||
    !check ||
    report.checkError ||
    !checked ||
    decision.repo !== sampleRepo ||
    decision.branch !== sampleBranch ||
    pull.number !== 1 ||
    pull.base !== ci.base ||
    report.approval !== ci.policyId ||
    decision.id !== ci.policyId ||
    decision.version !== ci.version ||
    JSON.stringify(decision.policy) !== JSON.stringify(ci.policy) ||
    decision.target.mode !== "order" ||
    decision.target.file !== orderPath ||
    check.name !== checkName(ci.policyId) ||
    check.status !== "completed" ||
    check.sha !== pull.head
  )
    return;
  const job = revisions[k];
  if (
    check.url !== jobUrl(job) ||
    report.digest !== job.digest ||
    check.conclusion !== job.conclusion ||
    JSON.stringify(assessment) !== JSON.stringify(job.assessment) ||
    JSON.stringify(report.observation) !== JSON.stringify(job.observation)
  )
    return;
  return job;
}

export async function verifyExample(history: History) {
  const {
    contracts: [contract],
    runs: [run],
  } = history;
  if (
    history.runs.length !== 1 ||
    history.contracts.length !== 1 ||
    run.hash !== referenceRun ||
    !checked
  )
    throw Error("Unexpected example recording.");
  await assertHistory(history);
  const [original, quiet, fixed] = run.results.map(({ observation }) =>
    evaluate(observation, contract.expectations),
  );
  if (
    original.observation.variant !== "broken" ||
    !variants.every((k) => {
      const replay = k === "quiet" ? quiet : fixed;
      const job = revisions[k];
      const { first, retry, shipments, proposal } = replay.observation;
      return (
        proposal?.resultHash === job.digest &&
        first.receipt === job.observation.first.receipt &&
        first.status === job.observation.first.status &&
        retry.receipt === job.observation.retry.receipt &&
        retry.status === job.observation.retry.status &&
        shipments.length === job.observation.shipmentCount &&
        replay.checks.filter((check) => check.passed).length === job.passed
      );
    })
  )
    throw Error("The recorded changes do not match the pull request.");
  return { contract, run, original, quiet, fixed };
}
export type RecordedCase = Awaited<ReturnType<typeof verifyExample>>;
