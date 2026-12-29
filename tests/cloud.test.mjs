import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { eligible, model } from "../cloud/client.mjs";
import { plan } from "../cloud/plan.mjs";
import { pairs, parseStream, summarize } from "../cloud/report.mjs";
import { examples } from "../code-study/oracle.ts";
import { oracle } from "../experiments/oracle.ts";

const read = (f) => JSON.parse(readFileSync(f, "utf8"));
test("free preflight requires every price, exact canonical version and provider endpoint", () => {
  const live = read("cloud/preflight/catalog.json");
  assert(eligible(live));
  for (const edit of [
    (m) => (m.cost.text.output.price = 0.01),
    (m) => (m.cost.text.input.price = 0.01),
    (m) => delete m.cost.text.input.cache,
    (m) => (m.cost.text.input.cache.read = 1),
    (m) => (m.id = "deepseek-v4.1-flash"),
    (m) => (m.canonical_id = "other"),
    (m) => (m.api = {}),
  ]) {
    const m = structuredClone(live);
    edit(m);
    assert(!eligible(m));
  }
});
test("the cloud route plan preserves all 16 user/system messages and schemas, plus three matched two-file pairs", () => {
  const frozen = plan();
  const original = read("experiments/measured/plan.json");
  assert.equal(frozen.calls.length, 22);
  for (const [i, c] of frozen.calls.entries()) {
    if (i < 16) {
      const prev = original.protocol.calls[i];
      assert.deepEqual([c.task, c.arm], [prev.task, prev.arm]);
      assert.deepEqual(c.request.messages, prev.request.messages);
      assert.deepEqual(
        c.request.response_format.json_schema.schema,
        prev.request.response_format.schema,
      );
    }
    const hidden = i < 16 ? oracle[c.task] : examples(c.task);
    for (const t of hidden) assert(!JSON.stringify(c.request).includes(t.name));
    assert(!("tools" in c.request));
    assert.equal(c.request.max_completion_tokens, 4096);
    assert.deepEqual(c.request.thinking, { type: "disabled" });
  }
});
test("the real 429 preflight left every arm unsent and no numeric pass rates", async () => {
  const report = await summarize("cloud/snapshot", "cloud/preflight");
  assert.deepEqual(report, read("cloud/snapshot/report.json"));
  assert.equal(report.preflight.http, 429);
  assert.equal(report.preflight.error, "provider.free-limit");
  assert.equal(report.rows.filter((x) => x.status === "not sent").length, 22);
  assert.equal(report.panels.routes.with, null);
  assert.equal(report.panels.modules.without, null);
});
test("stream parser separates typed result from auxiliary chunks and rejects missing or unconfirmed completions", () => {
  const stream = (name = model, reason = "stop") =>
    [
      { model: name, choices: [{ delta: { content: '{"a":' } }] },
      {
        model: name,
        choices: [{ delta: { content: "4}" }, finish_reason: reason }],
      },
      {
        model: name,
        choices: [],
        usage: { prompt_tokens: 14, completion_tokens: 6 },
      },
    ]
      .map((c) => "data: " + JSON.stringify(c) + "\n\n")
      .join("") + "data: [DONE]\n";
  assert.equal(parseStream(stream()).content, '{"a":4}');
  assert.equal(parseStream(stream(model, "length")).finish, "length");
  assert.throws(() => parseStream(stream().slice(0, -12)));
  assert.throws(() => parseStream(stream("wrong-model")));
  assert.throws(() => parseStream(stream(model, "error")));
});
test("incomplete pairs never enter either side of a comparison", () => {
  const r = (task, arm, status, passed) => ({
    task,
    arm,
    status,
    passed,
    panel: "routes",
  });
  const outcomes = pairs([
    r("a", "withMemory", "returned", true),
    r("a", "withoutMemory", "unavailable"),
    r("b", "withMemory", "returned", false),
    r("b", "withoutMemory", "returned", true),
  ]);
  assert.deepEqual(outcomes.routes, {
    planned: 2,
    complete: 1,
    unavailable: 1,
    unattempted: 0,
    with: 0,
    without: 1,
    gains: 0,
    losses: 1,
  });
});
