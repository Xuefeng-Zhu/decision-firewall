import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { assertHistory } from "../shared/verify.ts";
import { uniqueKeys } from "../shared/assessment.ts";
import { sentryLinks } from "../src/sentry-links.ts";

// The operator opts in to one specific, already recorded synthetic replay.
// No ingestion key, API token or general file-serving endpoint is involved.
export async function teamReplay(env, read = readFileSync) {
  const pin = env.DF_LOCAL_REPLAY_SHA256;
  if (!pin) return null;
  const raw = read(".local/teams/hosted-sentry.json", "utf8");
  if (createHash("sha256").update(raw).digest("hex") !== pin)
    throw new Error("Sentry replay differs from the explicitly selected file.");
  uniqueKeys(raw);
  const history = JSON.parse(raw);
  await assertHistory(history);
  const run = history.runs[0];
  const receipt = JSON.parse(
    read(".local/teams/hosted-sentry-receipt.json", "utf8"),
  );
  const context = {
    org: env.DF_SENTRY_ORG,
    projectId: env.DF_SENTRY_PROJECT_ID,
  };
  if (
    history.runs.length !== 1 ||
    !history.contracts.at(-1)?.decision.proof ||
    receipt.project !== context.projectId ||
    receipt.digest !== run.hash ||
    receipt.comparisonId !== run.id ||
    !run.results.every(
      ({ observation: o }) =>
        o.trace.correlation?.intake?.length &&
        sentryLinks({ sentry: context, trace: o.trace }),
    )
  ) {
    throw new Error(
      "Expected a matching Sentry project, receipt and approved development replay.",
    );
  }
  return JSON.stringify({ context, history });
}
