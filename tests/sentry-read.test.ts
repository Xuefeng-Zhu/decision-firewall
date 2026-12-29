import assert from "node:assert/strict";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import {
  readSentryEvent,
  sentryConfig,
  sentryEnabled,
  readTeamSentryEvent,
} from "../server/sentry-read.ts";
import { prepareReplay } from "../server/sentry-replay.ts";
import type { History } from "../shared/model.ts";
import { digest } from "../shared/hash.ts";
import { assess, parseEvidence } from "../shared/assessment.ts";
import { intake, presets } from "../src/work-data.ts";

const env = {
  DF_SENTRY_ORG: "synthetic-test",
  DF_SENTRY_PROJECT_ID: "9123000000000001",
  DF_SENTRY_READ_TOKEN: "synthetic-placeholder",
};
const settings = sentryConfig(env);
const exportPath = "docs/v4/film/evidence.json";
const local = readFileSync(exportPath, "utf8");
const film = JSON.parse(local) as History;
const run = film.runs[0];
const { trace } = run.results[0].observation;
const eventId = trace.errors[0].eventId;
const tags = [
  { key: "environment", value: "development" },
  { key: "synthetic", value: "true" },
];
const raw = {
  eventID: eventId,
  id: "irrelevant-internal-id",
  projectID: settings.projectId,
  type: "error",
  groupID: "23456",
  dateCreated: "2026-12-29T16:44:40.681000Z",
  contexts: {
    trace: { trace_id: trace.id },
    device: { name: "omitted-private-field" },
  },
  tags: [
    ...tags,
    { key: "df.comparison", value: run.id },
    { key: "df.proposal", value: trace.correlation!.proposalHash },
    { key: "variant", value: "broken" },
    { key: "customer", value: "omitted-private-field" },
  ],
  message: "omitted-private-field",
  entries: [{ private: "omitted-private-field" }],
  user: { email: "omitted-private-field" },
  permalink: "omitted-private-field",
};
const fromMock = (value: unknown = raw) =>
  readSentryEvent(settings, eventId, async () => Response.json(value));

test("one regional GET yields sanitized Reviews evidence, never an acceptance verdict", async () => {
  for (const [region, host] of [
    ["global", "sentry.io"],
    ["us", "us.sentry.io"],
    ["de", "de.sentry.io"],
  ]) {
    let calls = 0;
    const result = await readSentryEvent(
      { ...settings, region },
      eventId,
      async (url, init) => {
        calls++;
        assert.equal(
          url,
          "https://" +
            host +
            "/api/0/projects/synthetic-test/" +
            settings.projectId +
            "/events/" +
            eventId +
            "/?environment=development&collapse=adjacentEvents",
        );
        assert.equal(init.method, "GET");
        assert.equal(init.credentials, "omit");
        assert.equal(init.redirect, "error");
        assert.equal(init.body, undefined);
        assert.equal(
          new Headers(init.headers).get("authorization"),
          "Bearer " + settings.token,
        );
        assert(init.signal);
        return Response.json(raw);
      },
    );
    assert.equal(calls, 1);
    assert.deepEqual(result.trace, {
      id: trace.id,
      errors: [{ eventId, traceId: trace.id }],
    });
    assert.equal(
      result.sentry.issueUrl,
      "https://synthetic-test.sentry.io/issues/23456/",
    );
    assert.equal(result.sentry.observedAt, trace.startedAt);
    assert.equal(result.sentry.eventId, eventId);
    assert.equal(result.sentry.comparisonId, run.id);
    assert.equal(result.sentry.proposalHash, trace.correlation!.proposalHash);
    const text = JSON.stringify(result);
    assert.doesNotMatch(
      text,
      /omitted-private-field|synthetic-placeholder|verdict|retry|receipt/,
    );
    const opened = await intake(new File([text], "sentry-event.json"));
    assert("candidates" in opened);
    assert.deepEqual(opened.candidates[0].evidence, result);
    assert.equal(opened.policy.reviewer, "");
    const order = assess(
      { ...presets[0].policy, reviewer: "Alias" },
      opened.candidates[0].evidence,
    );
    assert.deepEqual(
      order.results.map((r) => r.status),
      ["missing", "missing", "missing", "fail"],
    );
  }
});

test("a synthetic error from another workload can be read without implying a replay", async () => {
  const generic = await fromMock({
    ...raw,
    tags: [tags[0], { key: "synthetic", value: "True" }],
  });
  assert.equal(generic.sentry.proposalHash, undefined);
  assert.equal(generic.sentry.variant, undefined);
  assert(!("replay" in generic));
});

test("no request without matching runtime configuration and event ID", async () => {
  let calls = 0;
  const transport = async () => {
    calls++;
    return Response.json(raw);
  };
  for (const change of [
    { region: "other" },
    { organization: "wrong.org" },
    { organization: "team/name" },
    { projectId: "missing" },
    { token: "" },
    { token: "line\nbreak" },
  ]) {
    await assert.rejects(
      readSentryEvent({ ...settings, ...change }, eventId, transport),
      /Configure/,
    );
  }
  for (const id of ["", "not-an-event", "0".repeat(32)])
    await assert.rejects(readSentryEvent(settings, id, transport), /event ID/);
  assert.throws(() => sentryConfig({}), /Configure/);
  assert.equal(calls, 0);
});

test("reject unrelated projects, events, malformed IDs, production and ambiguous tags", async () => {
  for (const overrides of [
    { type: "transaction" },
    { projectID: "9" },
    { eventID: "b".repeat(32) },
    { groupID: null },
    { groupID: "outside/path" },
    { contexts: { trace: { trace_id: "0".repeat(32) } } },
    { environment: "production" },
    { tags: [] },
    { tags: [{ key: "environment", value: "production" }, tags[1]] },
    { tags: [tags[0], { key: "synthetic", value: "false" }] },
    { tags: [...tags, tags[1]] },
    { tags: [...tags, { key: "df.comparison", value: run.id }] },
    { dateCreated: "invalid" },
  ])
    await assert.rejects(
      fromMock({ ...raw, ...overrides }),
      /synthetic development error/,
    );
});

test("never retry, follow a redirect, or echo provider and connection errors", async () => {
  for (const status of [302, 401, 403, 404, 429, 500]) {
    let requests = 0;
    await assert.rejects(
      readSentryEvent(settings, eventId, async () => {
        requests++;
        return new Response("omitted-private-field", {
          status,
          headers: { location: "https://example.invalid" },
        });
      }),
      (error) =>
        error instanceof Error &&
        !error.message.includes("omitted-private-field"),
    );
    assert.equal(requests, 1);
  }
  await assert.rejects(
    readSentryEvent(settings, eventId, async () => {
      throw new Error(settings.token);
    }),
    /^Error: Sentry read failed or returned invalid JSON. No event was imported.$/,
  );
});

test("bound decoded bytes and reject duplicate fields, invalid JSON and invalid UTF-8", async () => {
  for (const body of [
    "{",
    '{"projectID":"9",' + JSON.stringify(raw).slice(1),
    new Uint8Array([255]),
  ]) {
    await assert.rejects(
      readSentryEvent(settings, eventId, async () => new Response(body)),
      /invalid JSON/,
    );
  }
  for (const response of [
    new Response("", { headers: { "content-length": "2097153" } }),
    new Response(new Uint8Array(2097153)),
  ]) {
    await assert.rejects(
      readSentryEvent(settings, eventId, async () => response),
      /response limit/,
    );
  }
});

async function simulatedDeliveredHistory() {
  // This simulation is never saved or sent. Simulate only intake responses on
  // the public synthetic recording so the existing verifier checks all fields.
  const simulation = structuredClone(film);
  const current = simulation.runs[0];
  for (const result of current.results) {
    const t = result.observation.trace;
    t.correlation!.intake = t.errors.length ? [200, 200] : [200];
  }
  const { hash, ...data } = current;
  current.hash = await digest(data);
  return JSON.stringify(simulation);
}

test("replay binding requires a development receipt, matching proposal, trace, comparison and event", async () => {
  await assert.rejects(prepareReplay(local, eventId), /development intake/);
  const sample = await simulatedDeliveredHistory();
  await assert.rejects(
    prepareReplay(sample, "a".repeat(32)),
    /development intake/,
  );
  const merge = await prepareReplay(sample, eventId);
  const remote = await fromMock();
  for (const mismatch of [
    { traceId: "0".repeat(32) },
    { proposalHash: "0".repeat(64) },
    { eventId: "d".repeat(32) },
    { comparisonId: "other" },
    { variant: "fixed" },
  ]) {
    assert.throws(
      () => merge({ ...remote, sentry: { ...remote.sentry, ...mismatch } }),
      /does not match/,
    );
  }
  const evidence = merge(remote);
  assert.equal(evidence.replay.transactionId, trace.correlation!.transactionId);
  assert.equal(evidence.replay.eventId, remote.sentry.eventId);
  const encoded = JSON.stringify(evidence);
  assert.doesNotMatch(
    encoded,
    /reviewer|transcript|message|omitted-private-field|diffHash/,
  );
  const assessment = assess(
    { ...presets[0].policy, reviewer: "Alias" },
    parseEvidence(encoded),
  );
  assert.deepEqual(
    assessment.results.map((r) => r.status),
    ["fail", "fail", "pass", "fail"],
  );
  assert.equal(assessment.verdict, "failed");
});

test("CLI writes only a sanitized JSON observation, aborting mismatches before fetch", () => {
  const command = (args: string[]) =>
    spawnSync(
      process.execPath,
      [
        "--import",
        "tsx",
        "--input-type=module",
        "-e",
        'globalThis.fetch = async () => { console.error("MOCK_READ"); return Response.json(' +
          JSON.stringify(raw) +
          ') }; await import("./scripts/sentry-event.ts");',
        "scripts/sentry-event.ts",
        ...args,
      ],
      { env: { ...env, PATH: process.env.PATH }, encoding: "utf8" },
    );
  const args = ["--project=" + settings.projectId, "--event=" + eventId];
  const accepted = command(args);
  assert.equal(accepted.status, 0, accepted.stderr);
  assert.equal(accepted.stderr.trim(), "MOCK_READ");
  assert.equal(JSON.parse(accepted.stdout).sentry.traceId, trace.id);
  assert.doesNotMatch(
    accepted.stdout,
    /omitted-private-field|synthetic-placeholder/,
  );
  for (const rejected of [
    command(["--project=1", args[1]]),
    command([...args, "--replay=" + exportPath]),
  ]) {
    assert.equal(rejected.status, 2);
    assert.equal(rejected.stdout, "");
    assert.doesNotMatch(
      rejected.stderr,
      /MOCK_READ|omitted-private-field|synthetic-placeholder/,
    );
  }
});

test("only the configured team’s owners and editors can read an event, with revocation checked before release", async () => {
  const config = { ...env, DF_SENTRY_TEAM_ID: "team-a" };
  const member = { id: "team-a", role: "owner" };
  let requests = 0;
  const request = async () => {
    requests++;
    return Response.json(raw);
  };
  for (const current of [
    { id: "team-b", role: "owner" },
    { ...member, role: "viewer" },
    { ...member, role: "" },
  ]) {
    assert(!sentryEnabled(current, config));
    await assert.rejects(
      readTeamSentryEvent(async () => current, config, eventId, request),
      /unavailable/,
    );
  }
  for (const change of [
    { DF_SENTRY_TEAM_ID: "" },
    { DF_SENTRY_PROJECT_ID: "1" },
    { DF_SENTRY_READ_TOKEN: "" },
  ]) {
    assert(!sentryEnabled(member, { ...config, ...change }));
    await assert.rejects(
      readTeamSentryEvent(
        async () => member,
        { ...config, ...change },
        eventId,
        request,
      ),
      /unavailable/,
    );
  }
  await assert.rejects(
    readTeamSentryEvent(
      async () => {
        throw new Error("No membership");
      },
      config,
      eventId,
      request,
    ),
    /No membership/,
  );
  assert.equal(requests, 0);
  for (const role of ["owner", "editor"]) {
    const who = { ...member, role };
    assert(sentryEnabled(who, config));
    const output = await readTeamSentryEvent(
      async () => who,
      config,
      eventId,
      request,
    );
    assert.deepEqual(output, await fromMock());
  }
  let checks = 0;
  await assert.rejects(
    readTeamSentryEvent(
      async () => (++checks === 1 ? member : { ...member, role: "viewer" }),
      config,
      eventId,
      request,
    ),
    /unavailable/,
  );
  assert.equal(checks, 2);
  assert.equal(requests, 3);
});
