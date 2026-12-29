import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, realpathSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { readHistory, workspace } from "./history.ts";
import { examples } from "./oracle.ts";
import { tasks, type TaskId } from "./tasks.ts";

// The transport grammar is task-independent. The per-file allowlist is checked
// independently before Git or Node receives anything from an edit.
export const schema = {
  type: "object",
  properties: {
    edits: {
      type: "array",
      minItems: 2,
      maxItems: 2,
      items: {
        type: "object",
        properties: {
          file: { type: "string" },
          before: { type: "string" },
          after: { type: "string" },
        },
        required: ["file", "before", "after"],
        additionalProperties: false,
      },
    },
  },
  required: ["edits"],
  additionalProperties: false,
};

const fixtures = (Object.keys(tasks) as TaskId[]).map((id) => {
  const { entry, allowed, title, incident } = tasks[id];
  const { files, decision, checkpoint } = readHistory(id);
  const rules = Object.entries(allowed).map(([filename, after]) => {
    const file = "src/" + filename;
    const lines = files[file]
      .split("\n")
      .filter((s) => s.trim().startsWith("throw new Error("));
    assert.equal(lines.length, 1);
    return { file, before: lines[0].trim(), after: [...after] };
  });
  const instructions = [
    "Return only a JSON object with edits, an array of exactly two objects. Edit both listed files. Each object must have file, before and after strings. Copy file and before exactly. For after copy ONE allowed statement from that file. No indentation, fences, or extra fields.",
    ...rules.map(({ file, before, after }) =>
      JSON.stringify({ file, before, allowed: after }),
    ),
  ].join("\n");
  return {
    task: Object.freeze({
      id,
      title,
      incident,
      files,
      decision,
      checkpoint,
      instructions,
    }),
    rules,
    entry,
  };
});
export const cases = fixtures.map((f) => f.task);

type Edit = { file: string; before: string; after: string };
type Check = {
  name: string;
  passed: boolean;
  expected: string;
  actual: string;
};
export type Grade = {
  passed: boolean;
  checks: Check[];
  diff: string;
  error?: string;
};

function exact(
  value: unknown,
  fields: string[],
): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === fields.length &&
    fields.every((key) => Object.hasOwn(value, key))
  );
}

function parseEdits(
  response: string,
  rules: (typeof fixtures)[number]["rules"],
): Edit[] {
  if (typeof response !== "string" || Buffer.byteLength(response) > 8192)
    throw new Error("Expected at most 8 KiB of JSON.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(response);
  } catch {
    throw new Error("Invalid JSON.");
  }
  if (
    !exact(parsed, ["edits"]) ||
    !Array.isArray(parsed.edits) ||
    parsed.edits.length !== 2
  )
    throw new Error("Expected only an edits array of length two.");
  const edits = parsed.edits;
  if (!edits.every((edit) => exact(edit, ["file", "before", "after"])))
    throw new Error("Unexpected edit shape.");
  return rules.map((rule) => {
    const matching = edits.filter((e) => e.file === rule.file);
    if (matching.length !== 1)
      throw new Error("Expected one edit for each declared file.");
    if (matching[0].before !== rule.before)
      throw new Error("Source statement does not match.");
    const after = rule.after.find((value) => value === matching[0].after);
    if (!after) throw new Error("Replacement outside the allowed statements.");
    // All three returned strings come from the trusted fixture.
    return { file: rule.file, before: rule.before, after };
  });
}

export async function grade(id: string, response: string): Promise<Grade> {
  const fixture = fixtures.find((f) => f.task.id === id);
  if (!fixture)
    return { passed: false, checks: [], diff: "", error: "Unknown task." };
  let edits: Edit[];
  try {
    edits = parseEdits(response, fixture.rules);
  } catch (e) {
    return { passed: false, checks: [], diff: "", error: (e as Error).message };
  }

  const { task, entry } = fixture;
  const { temp, options, git } = workspace("df-code-");
  try {
    const write = (files: Record<string, string>) => {
      for (const [name, bytes] of Object.entries(files))
        writeFileSync(join(temp.path, name), bytes);
    };
    mkdirSync(join(temp.path, "src"));
    write(task.files);
    git("add", "--", "src");
    const candidate = { ...task.files };
    for (const edit of edits) {
      const source = task.files[edit.file];
      assert.equal(source.split(edit.before).length, 2);
      candidate[edit.file] = source.replace(edit.before, edit.after);
    }
    write(candidate);
    const diff = git(
      "diff",
      "--no-color",
      "--no-ext-diff",
      "--no-textconv",
      "--",
      "src",
    );
    assert.equal(diff.match(/^diff --git /gm)?.length, 2);

    // Reconstruct the submitted candidate from its patch on pristine files.
    git("checkout-index", "--force", "--all", "--index");
    for (const args of [["--check", "--index"], ["--index"]]) {
      execFileSync("git", ["apply", ...args, "-"], { ...options, input: diff });
    }
    for (const [name, bytes] of Object.entries(candidate))
      assert.equal(readFileSync(join(temp.path, name), "utf8"), bytes);

    // The subprocess sees inputs alone. Its entry point and source bytes are
    // trusted constants. It cannot write files or inspect the test definitions.
    const tests = examples(task.id);
    const runner =
      'import { report } from "./src/' +
      entry +
      '";' +
      'let input="";for await(const chunk of process.stdin)input+=chunk;' +
      "process.stdout.write(JSON.stringify(JSON.parse(input).map(report)));";
    const stdout = execFileSync(
      process.execPath,
      [
        "--permission",
        "--allow-fs-read=" + realpathSync(join(temp.path, "src")),
        "--input-type=module",
        "-e",
        runner,
      ],
      {
        ...options,
        env: { LANG: "C" },
        input: JSON.stringify(tests.map((t) => t.input)),
      },
    );
    const observed = JSON.parse(stdout.toString());
    assert.equal(observed.length, tests.length);
    const checks = tests.map(({ name, expected }, i) => ({
      name,
      passed: isDeepStrictEqual(expected, observed[i]),
      expected: JSON.stringify(expected),
      actual: JSON.stringify(observed[i]),
    }));
    return { passed: checks.every((c) => c.passed), checks, diff };
  } finally {
    temp.remove();
  }
}
