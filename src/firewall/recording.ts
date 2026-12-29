import { referenceRun } from "../../hosted/reference";
import type { History } from "../../shared/model";
import { assertHistory, evaluate } from "../../shared/verify";

// These commits contain the same handler bytes as the offline recording.
// They were run separately. Neither Actions job evaluated an approved rule.
export const revisions = {
  quiet: {
    head: "6294ca816ded50a2347354975f48fdd179589a3b",
    digest: "b2e9eac3a5f4e8f4274df5ec2af759eb8e126ac4967fb8d95ff22f4e3c15fa9a",
    run: "52628586475",
  },
  fixed: {
    head: "ea69b1d88353dd04686c840820074108fea62aa2",
    digest: "6b242a5db998d4d63f0b7f3fbc37f8cdcb881a5c6b3ba147f80e44089177e38d",
    run: "52628810533",
  },
};
export const publication = "4727a4281cde24a0b78feed25bdd01a3dddb41dc";
export async function verifyExample(history: History) {
  const {
    contracts: [contract],
    runs: [run],
  } = history;
  if (
    history.runs.length !== 1 ||
    history.contracts.length !== 1 ||
    run.hash !== referenceRun
  )
    throw Error("Unexpected example recording.");
  await assertHistory(history);
  const [original, quiet, fixed] = run.results.map(({ observation }) =>
    evaluate(observation, contract.expectations),
  );
  if (
    original.observation.variant !== "broken" ||
    quiet.observation.proposal?.resultHash !== revisions.quiet.digest ||
    fixed.observation.proposal?.resultHash !== revisions.fixed.digest
  )
    throw Error("The recorded changes do not match the pull request.");
  return { contract, run, original, quiet, fixed };
}
export type RecordedCase = Awaited<ReturnType<typeof verifyExample>>;
