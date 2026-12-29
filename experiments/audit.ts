import { strict as assert } from "node:assert";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { json, key, protocol, root, sha, type Raw } from "./protocol.ts";
import { tasks } from "./tasks.ts";
import { assess, diff, summarize } from "./score.ts";

export function resolveRun(label: string) {
  if (!/^[a-z0-9][a-z0-9_-]{0,47}$/.test(label))
    throw Error(
      "Choose a new run name using letters, digits, underscores and hyphens",
    );
  return join(root, label);
}

export function audit(label: string, materialize = false) {
  const folder = resolveRun(label);
  const read = (name: string) => readFileSync(join(folder, name), "utf8");
  const matched = (name: string, contents: string) => {
    if (materialize)
      writeFileSync(join(folder, name), contents, { flag: "wx" });
    else assert.equal(read(name), contents, name + " differs from replay");
  };
  const frozen = JSON.parse(read("plan.json"));
  const expected = protocol();
  assert.deepEqual(
    frozen.protocol,
    expected,
    "Source, oracle or call plan changed",
  );
  assert.equal(frozen.hash, sha(json(expected)));
  const files = readdirSync(join(folder, "raw")).sort();
  assert.deepEqual(files, expected.calls.map((c) => key(c) + ".json").sort());
  const results = expected.calls.map((c) => {
    const id = key(c);
    const raw: Raw = JSON.parse(read("raw/" + id + ".json"));
    assert.ok(
      Date.parse(raw.startedAt) >= Date.parse(frozen.startedAt),
      "Call predates plan",
    );
    const result = assess(c, raw);
    if (result.applied) {
      const task = tasks.find((t) => t.id === c.task)!;
      matched("patches/" + id + ".diff", diff(task, result.applied));
      matched("routes/" + id + ".json", json(result.applied));
    }
    return result;
  });
  matched("results.json", json(results));
  const summary = summarize(results);
  matched("summary.json", json(summary));
  if (label === "measured" && !materialize)
    assert.equal(
      readFileSync(join(root, "summary.json"), "utf8"),
      json(summary),
      "UI summary drift",
    );
  return summary;
}
if (import.meta.main) {
  const { rows, ...counts } = audit(process.argv[2] ?? "measured");
  console.log(
    "Matched requests, raw replies, files, diffs and hidden-case results verified.",
  );
  console.log(counts);
}
