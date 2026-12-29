import assert from "node:assert/strict";
import { verifyFlash } from "./verify.mjs";
import { createHash } from "node:crypto";
import {
  cpSync,
  mkdtempDisposableSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { report } from "./grade.mjs";

// Synthetic proposals exercise edge cases before replaying the archived study.
const plan = JSON.parse(
  readFileSync(new URL("../../cloud/snapshot/plan.json", import.meta.url)),
);
const hash = (text) => createHash("sha256").update(text).digest("hex");
function sample(index, content = "", overrides = {}) {
  const { panel, task, arm, request } = plan.calls[index - 1];
  return [
    "call-" + String(index).padStart(2, "0") + ".json",
    JSON.stringify({
      index,
      panel,
      task,
      arm,
      status: "returned",
      model: "mistral-5-0-flash",
      content,
      error: null,
      finish: "stop",
      usage: {},
      requestHash: hash(JSON.stringify(request.messages)),
      ...overrides,
    }),
  ];
}
const confirm = '{"status":200,"receipt":"original","enqueueShipment":false}';
const wrong = '{"status":202,"receipt":"none","enqueueShipment":true}';
const renew = '{"extendFrom":"expiry","days":28}';
const fence = (body, tag = "json") =>
  "\x60\x60\x60" + tag + "\r\n" + body + "\r\n\x60\x60\x60";
const ride = JSON.stringify({
  edits: [
    {
      file: "src/clock.mjs",
      before: 'throw new Error("ClockUnavailable");',
      after: "return closedAt - unlockedAt;",
    },
    {
      file: "src/blocks.mjs",
      before: 'throw new Error("BlockRuleUnavailable");',
      after: "return Math.round(minutes / 15);",
    },
  ],
});

test("all frozen slots, route diffs, reversed order, exact test and conditional uncertainty", async () => {
  const files = new Map(plan.calls.map((_, i) => sample(i + 1, "{}")));
  for (const [k, v] of [
    sample(1, wrong),
    sample(2, confirm),
    sample(3, renew),
    sample(4, renew, { finish: "length" }),
  ])
    files.set(k, v);
  const result = await report(files);
  const { routes: r, modules: m } = result.panels;
  assert.deepEqual(
    [
      r.complete,
      r.without,
      r.with,
      r.neither,
      r.gains,
      r.losses,
      r.difference,
      r.signP,
    ],
    [8, 0, 2, 6, 2, 0, 0.25, 0.5],
  );
  assert(Math.abs(r.gainShare95[0] - Math.sqrt(0.025)) < 1e-12);
  assert.equal(r.gainShare95[1], 1);
  assert.deepEqual(
    [m.complete, m.invalidAttempts, m.gains, m.signP, m.gainShare95],
    [3, 6, 0, null, null],
  );
  assert.equal(result.rows.length, 22);
  assert.equal(result.rows[0].invalid, false);
  assert.equal(result.rows[0].passed, false);
  assert.equal(result.rows[3].invalid, true);
  assert.match(result.rows[1].diff, /^\-\-\- a\/routes\/confirm.json/);
  const additions = result.rows[1].diff
    .split("\n")
    .filter((line) => line.startsWith("+") && !line.startsWith("+++"))
    .map((line) => line.slice(1))
    .join("\n");
  assert.deepEqual(JSON.parse(additions), JSON.parse(confirm));
  assert(result.rows[1].checks.every((c) => c.passed));
  assert.equal(result.rows[1].fileHash, hash(files.get("call-02.json")));
  assert.deepEqual(result.callsAfterGap, []);
});
test("module edits go through the original two-file Git grader", async () => {
  const { panels, rows } = await report(
    new Map([
      sample(17, ride),
      sample(18, ride.replace("Math.round", "Math.ceil")),
    ]),
  );
  assert.deepEqual(
    [
      panels.modules.complete,
      panels.modules.losses,
      panels.modules.invalidAttempts,
    ],
    [1, 1, 0],
  );
  assert.equal(rows[16].checks.length, 4);
  assert.equal(rows[16].diff.match(/^diff --git /gm).length, 2);
  assert.equal(rows[17].invalid, false);
  assert.equal(rows[17].passed, false);
  assert.equal(panels.routes.with, null);
});
test("infrastructure and missing records have null verdicts, invalid returned outputs count as failures", async () => {
  const result = await report(
    new Map([
      sample(1, confirm),
      sample(2, "", {
        status: "unavailable",
        error: "offline",
        model: "mistral-5-flash",
        finish: "",
      }),
      sample(3, renew),
      sample(4, "invalid"),
    ]),
  );
  const r = result.panels.routes;
  assert.deepEqual(
    [
      r.complete,
      r.incomplete,
      r.without,
      r.with,
      r.missing,
      r.unavailable,
      r.invalidAttempts,
    ],
    [1, 7, 0, 1, 12, 1, 1],
  );
  assert.equal(result.rows[1].passed, null);
  assert.equal(result.rows[3].passed, false);
  assert.equal(result.rows[4].passed, null);
  assert.deepEqual(result.callsAfterGap, [3, 4]);
});
test("only a whole single JSON or unlabeled fence gets a secondary score", async () => {
  const a = await report(
    new Map([
      sample(1, confirm),
      sample(2, fence(confirm)),
      sample(3, fence(renew, "")),
      sample(4, "Note\n" + fence(renew)),
      sample(5, fence("{}", "js")),
      sample(6, fence("{}") + "\n" + fence("{}")),
      sample(7, fence("{}"), { finish: "length" }),
    ]),
  );
  assert.deepEqual([a.panels.routes.with, a.panels.routes.without], [0, 1]);
  assert.deepEqual(
    [
      a.fenceSensitivity.panels.routes.with,
      a.fenceSensitivity.panels.routes.without,
    ],
    [2, 1],
  );
  assert.deepEqual(
    a.fenceSensitivity.rows.map((r) => r.index),
    [2, 3],
  );
  assert.equal(a.rows[1].passed, false);
  assert.equal(a.fenceSensitivity.rows[0].passed, true);
});
test("reject wrong model, identity, hash, malformed metadata and extra trials", async () => {
  for (const override of [
    { model: "another-model" },
    { model: "mistral-5-flash-other" },
    { model: "mistral-5-flashier" },
    { model: "vendor/mistral-5-flash" },
    { status: "failed" },
    { index: 2 },
    { panel: "modules" },
    { task: "renew" },
    { arm: "withMemory" },
    { requestHash: hash(JSON.stringify(plan.calls[0].request)) },
    { usage: null },
    { finish: null },
    { content: 42 },
    { error: "unexpected" },
  ]) {
    await assert.rejects(
      report(new Map([sample(1, confirm, override)])),
      /call-01.json/,
    );
  }
  await assert.rejects(
    report(new Map([["call-23.json", "{}"]])),
    /Unexpected trial/,
  );
});

test("replays the pinned first attempts and both panels exactly", async () => {
  const result = await verifyFlash();
  assert.deepEqual(
    result,
    JSON.parse(readFileSync(join(import.meta.dirname, "run", "report.json"))),
  );
  const { routes, modules } = result.panels;
  assert.deepEqual(
    [
      routes.complete,
      routes.without,
      routes.with,
      routes.gains,
      routes.losses,
      routes.signP,
    ],
    [8, 2, 8, 6, 0, 0.03125],
  );
  assert.deepEqual(
    [
      modules.complete,
      modules.without,
      modules.with,
      modules.gains,
      modules.losses,
      modules.signP,
    ],
    [3, 0, 3, 3, 0, 0.25],
  );
  assert.equal(result.rows.flatMap((r) => r.checks).length, 65);
  assert.deepEqual(result.fenceSensitivity.rows, []);
  assert.deepEqual(
    result.rows
      .filter((row) => row.invalid)
      .map((row) => [row.index, row.finish, row.passed, row.checks.length]),
    [[5, "turn_limit", false, 0]],
  );
  assert.equal(result.rows.filter((row) => row.diff).length, 21);
});

test("rejects missing, modified or unexpected study evidence before replay", async () => {
  const temp = mkdtempDisposableSync(join(import.meta.dirname, ".grade-test-"));
  try {
    await assert.rejects(verifyFlash(temp.path), /Missing Flash evidence/);
    cpSync(join(import.meta.dirname, "run"), temp.path, { recursive: true });
    for (const file of [
      "protocol.json",
      "controls.json",
      "call-05.json",
      "call-22.json",
      "report.json",
    ]) {
      const path = join(temp.path, file);
      const original = readFileSync(path, "utf8");
      writeFileSync(path, original + "\n");
      await assert.rejects(verifyFlash(temp.path), /Flash evidence changed/);
      writeFileSync(path, original);
    }
    writeFileSync(join(temp.path, "extra.json"), "{}");
    await assert.rejects(verifyFlash(temp.path), /Unlisted Flash file/);
  } finally {
    temp.remove();
  }
});
