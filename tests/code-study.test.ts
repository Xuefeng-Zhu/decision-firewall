import assert from "node:assert/strict";
import test from "node:test";
import { cases, grade, schema } from "../code-study/index.ts";
import { tasks } from "../code-study/tasks.ts";
import { examples } from "../code-study/oracle.ts";

test("independent Entire histories predate distinct edit sites with no hidden test leakage", () => {
  assert.equal(cases.length, 3);
  assert.equal(new Set(cases.map((c) => c.checkpoint)).size, cases.length);
  for (const c of cases) {
    const visible = JSON.stringify([
      c.files,
      c.incident,
      c.title,
      c.instructions,
      schema,
    ]);
    assert.equal(Object.keys(c.files).length, 3);
    assert.match(c.checkpoint, /^[0-9A-Z]{26}$/);
    assert.ok(!visible.includes(c.checkpoint));
    assert.ok(!visible.includes(c.decision));
    for (const t of examples(c.id)) assert.ok(!visible.includes(t.name));
  }
});

function editsFor(c: (typeof cases)[number], first = 0, second = 0) {
  return Object.entries(tasks[c.id].allowed).map(([key, choices], index) => {
    const file = "src/" + key;
    return {
      file,
      before: c.files[file]
        .split("\n")
        .find((line) => line.trim().startsWith("throw "))!
        .trim(),
      after: choices[index === 0 ? first : second],
    };
  });
}

for (const c of cases) {
  test(
    c.id +
      " applies all nine two-module diffs and exactly one passes all four hidden checks",
    async () => {
      let passed = 0;
      const diffs = new Set<string>();
      for (let a = 0; a < 3; a++)
        for (let b = 0; b < 3; b++) {
          const edits = editsFor(c, a, b);
          const result = await grade(c.id, JSON.stringify({ edits }));
          assert.equal(result.error, undefined);
          assert.equal(result.checks.length, 4);
          assert.equal(
            result.passed,
            result.checks.every((check) => check.passed),
          );
          assert.equal(result.diff.match(/^diff --git /gm)?.length, 2);
          for (const edit of edits) {
            assert.ok(result.diff.includes("+++ b/" + edit.file));
            assert.ok(result.diff.includes("+  " + edit.after));
          }
          diffs.add(result.diff);
          if (result.passed) passed++;
        }
      assert.equal(diffs.size, 9);
      assert.equal(passed, 1);
    },
  );
}

test("malformed and out-of-grammar proposals fail before any source is executed", async () => {
  const [a, b] = editsFor(cases[0]);
  const invalid = [
    "not json",
    "",
    " ".repeat(8193),
    JSON.stringify({ edits: [a, b], extra: "ignored?" }),
    ...[
      [],
      [a],
      [a, b, b],
      [a, a],
      [a, { ...b, after: "return 0;" }],
      [a, { ...b, before: "wrong" }],
      [a, { ...b, file: "src/other.mjs" }],
      [a, { ...b, extra: true }],
      [a, null],
    ].map((edits) => JSON.stringify({ edits })),
  ];
  for (const response of invalid) {
    const result = await grade("ride", response);
    assert.equal(result.passed, false);
    assert.equal(result.diff, "");
    assert.equal(result.checks.length, 0);
    assert.ok(result.error);
  }
  assert.equal((await grade("unlisted", "{}")).error, "Unknown task.");
});
