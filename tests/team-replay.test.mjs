import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { digest } from "../shared/hash.ts";
import { teamReplay } from "../scripts/team-replay.mjs";
import { sentryLinks } from "../src/sentry-links.ts";

const raw = readFileSync("docs/v4/film/evidence.json", "utf8");
const simulated = JSON.parse(raw);
const run = simulated.runs[0];
for (const { observation: o } of run.results)
  o.trace.correlation.intake = o.trace.errors.length ? [200, 200] : [200];
const { hash, ...rest } = run;
run.hash = await digest(rest);
const payload = JSON.stringify(simulated);
const pin = (text) => createHash("sha256").update(text).digest("hex");
const context = { org: "dev-synthetic", projectId: "1234" };
const env = {
  DF_LOCAL_REPLAY_SHA256: pin(payload),
  DF_SENTRY_ORG: context.org,
  DF_SENTRY_PROJECT_ID: context.projectId,
};
const read =
  (file = payload, project = context.projectId) =>
  (path) =>
    path.endsWith("receipt.json")
      ? JSON.stringify({
          digest: JSON.parse(file).runs[0].hash,
          comparisonId: run.id,
          project,
        })
      : file;
test("private replay requires opt-in and matching file, project and intake", async () => {
  assert.equal(await teamReplay({}, () => assert.fail("no access")), null);
  const saved = JSON.parse(
    await teamReplay({ ...env, UNRELATED: "omitted" }, read()),
  );
  assert.deepEqual(saved, { context, history: simulated });
  await assert.rejects(teamReplay(env, read(raw)), /differs/);
  await assert.rejects(
    teamReplay({ ...env, DF_LOCAL_REPLAY_SHA256: pin(raw) }, read(raw)),
    /matching Sentry/,
  );
  await assert.rejects(
    teamReplay(env, read(payload, "5678")),
    /matching Sentry/,
  );
});
test("only valid Sentry identifiers can create external links", () => {
  const { trace } = run.results[0].observation;
  const links = sentryLinks({ sentry: context, trace });
  assert.equal(new URL(links.trace).origin, "https://dev-synthetic.sentry.io");
  assert.equal(
    new URL(links.event).searchParams.get("query"),
    trace.errors[0].eventId,
  );
  assert.equal(
    sentryLinks({
      sentry: context,
      trace: { ...trace, id: run.results[1].observation.trace.id },
    }).event,
    null,
  );
  assert.equal(
    sentryLinks({ sentry: { ...context, org: "unrelated.example" }, trace }),
    undefined,
  );
  assert.equal(
    sentryLinks({ sentry: { ...context, projectId: "unknown" }, trace }),
    undefined,
  );
  assert.equal(sentryLinks({ sentry: context, trace: { id: [] } }), undefined);
});
