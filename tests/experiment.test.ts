import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempDisposableSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { tasks } from "../experiments/tasks.ts";
import {
  arms,
  protocol,
  read,
  route,
  rationale,
  request,
} from "../experiments/protocol.ts";
import { parsePatch, score, signP } from "../experiments/score.ts";
import { audit } from "../experiments/audit.ts";
import { oracle } from "../experiments/oracle.ts";
import { handle } from "../experiments/runtime.ts";

test("all paired incident requests differ only in the single memory slot", () => {
  const plan = protocol();
  assert.equal(plan.calls.length, 16);
  for (const t of tasks) {
    const pair = plan.calls.filter((c) => c.task === t.id);
    assert.deepEqual(pair.map((c) => c.arm).sort(), [...arms].sort());
    const a = request(t, null),
      b = request(t, rationale(t));
    const patched = JSON.stringify(a).replace("(none)", rationale(t));
    assert.equal(patched, JSON.stringify(b));
    assert(!read(route(t)).includes(rationale(t)));
    for (const c of pair) {
      const prompt = JSON.stringify(c.request);
      assert(!prompt.includes("expected"));
      for (const check of oracle[t.id]) assert(!prompt.includes(check.name));
    }
  }
});
test("all initial routes fail and each hidden suite accepts some valid setting", () => {
  for (const task of tasks) {
    const base = JSON.parse(read(route(task)));
    assert.equal(handle(task.id, base, oracle[task.id][0].input).status, 500);
    assert.equal(score(task, null).ok, false);
    const configs = Object.entries(task.fields).reduce<
      Record<string, string | number | boolean>[]
    >(
      (prior, [name, options]) =>
        prior.flatMap((c) => options.map((v) => ({ ...c, [name]: v }))),
      [{}],
    );
    assert.equal(
      configs.filter((c) => score(task, c).ok).length,
      1,
      "Ambiguous checks for " + task.id,
    );
  }
});
test("unknown fields, incomplete proposals and code cannot be installed", () => {
  const task = tasks[0];
  for (const proposal of [
    "{}",
    "[]",
    "process.exit(1)",
    '{"status":200,"receipt":"other","enqueueShipment":false}',
    '{"status":200,"receipt":"original","enqueueShipment":false,"extra":1}',
  ]) {
    assert.throws(() => parsePatch(task, proposal));
  }
});
test("paired sign test counts discordant incidents only", () => {
  assert.equal(signP(0, 0), 1);
  assert.equal(signP(1, 1), 1);
  assert.equal(signP(8, 0), 2 / 256);
  assert.equal(signP(1, 7), 18 / 256);
  assert.equal(signP(7, 1), 18 / 256);
});

test("offline audit reconstructs all measured proposals and UI totals", () => {
  const result = audit("measured");
  assert.equal(result.tasks, 8);
  assert.equal(result.totalChecks, 22);
  assert.deepEqual(
    [
      result.withoutMemory,
      result.withMemory,
      result.gained,
      result.lost,
      result.both,
      result.neither,
      result.signP,
    ],
    [0, 3, 3, 0, 0, 5, 0.25],
  );
  assert.deepEqual([result.withoutChecks, result.withChecks], [8, 16]);
  const confirm = result.rows.find((r) => r.id === "confirm")!;
  assert.equal(confirm.withoutPatch, confirm.withPatch);
  assert.equal(confirm.withPassed, 2);
});

test("all sixteen saved diffs apply as-is to disposable routes and replay to the recorded outcomes", () => {
  const dir = mkdtempDisposableSync(join(tmpdir(), "firewall-audit-"));
  try {
    mkdirSync(join(dir.path, "routes"));
    const summary = audit("measured");
    for (const t of tasks)
      for (const arm of arms) {
        const file = join(dir.path, route(t));
        const key = t.id + "-" + arm;
        writeFileSync(file, read(route(t)));
        const reply = JSON.parse(
          JSON.parse(read("measured/raw/" + key + ".json")).body,
        );
        assert.equal(reply.usage.prompt_tokens_details.cached_tokens, 0);
        assert(reply.usage.completion_tokens <= 130);
        assert.equal(reply.choices[0].finish_reason, "stop");
        execFileSync("git", ["apply", "--no-index", "-"], {
          cwd: dir.path,
          input: read("measured/patches/" + key + ".diff"),
          env: {
            PATH: process.env.PATH,
            GIT_CONFIG_NOSYSTEM: "1",
            GIT_CONFIG_GLOBAL: "/dev/null",
          },
        });
        const actual = readFileSync(file, "utf8");
        assert.equal(actual, read("measured/routes/" + key + ".json"));
        const config = JSON.parse(actual);
        assert.deepEqual(config, JSON.parse(reply.choices[0].message.content));
        const checks = oracle[t.id].map((test) => {
          const observed = handle(t.id, config, test.input);
          return Object.entries(test.expected).every(
            ([field, value]) => observed[field] === value,
          );
        });
        assert.equal(
          checks.every(Boolean),
          summary.rows.find((r) => r.id === t.id)![arm],
        );
      }
  } finally {
    dir.remove();
  }
});
