import { examples } from "../code-study/oracle.ts";
import { oracle } from "../experiments/oracle.ts";
import { handle } from "../experiments/runtime.ts";
import { tasks, type Config } from "../experiments/tasks.ts";
import type { flash } from "../server/flash.ts";
import type { repairCases } from "../server/repair.ts";
import type { study } from "../server/study.ts";
import { digest } from "../shared/hash.ts";

export type StudyData = {
  flash: ReturnType<typeof flash>;
  cases: ReturnType<typeof repairCases>;
  matrix: typeof import("../docs/v3/repair-matrix.json");
  study: ReturnType<typeof study>;
};

// Canonical digests of the verified v2–v4 public exports. Object key order
// can change in storage. Raw CLI and Git verification runs at build time.
const pins = {
  flash: "88efec8df6130d668c64923d97dbaa11da80b187a333364d74973cee5ff9b0ae",
  cases: "b4a90d215f2a03a0f6ac564202d56429d7d03cf4902734b069178fce69e62e44",
  matrix: "cadde8a2d3fb66880755fc262b35b54cd884b61bf00d2ddc9f6ab0de2fa05fb1",
  study: "81bdaa32f3265fd4d400cb3ca94d6b7ac822606bdf8d4bf8677015926989a435",
};

function check(ok: unknown): asserts ok {
  if (!ok) throw new Error("Study evidence differs from the verified release.");
}

async function verify(data: StudyData, ...keys: (keyof StudyData)[]) {
  for (const key of keys) check((await digest(data[key])) === pins[key]);
}

async function sha(text: string) {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return Array.from(new Uint8Array(hash), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

// Use the real Node execution for this pair of edits from the exhaustive
// matrix. Re-evaluate all four observations against the independent oracle.
async function repair(data: StudyData, task: unknown, picks: unknown) {
  const item = data.cases.find((c) => c.id === task);
  if (
    !item ||
    !Array.isArray(picks) ||
    picks.length !== 2 ||
    !item.modules.every(
      (m, i) => Number.isInteger(picks[i]) && m.options[picks[i]],
    )
  )
    throw new Error("Select one listed edit for each module.");
  const matrix = data.matrix.results.find((m) => m.task === task);
  check(
    matrix &&
      matrix.checkpoint === item.checkpoint &&
      matrix.editCommit === item.editCommit,
  );
  const row = matrix.attempts.find((a) =>
    a.picks.every((n, i) => n === picks[i]),
  );
  check(row && (await sha(row.diff)) === row.hash);
  const checks = examples(item.id).map(({ name, expected }, i) => {
    const saved = row.checks[i];
    check(saved.name === name && saved.expected === JSON.stringify(expected));
    return { ...saved, passed: saved.actual === saved.expected };
  });
  const passed = checks.every((c) => c.passed);
  check(
    passed === row.passed &&
      (await digest(checks)) === (await digest(row.checks)),
  );
  return {
    id: item.id,
    checkpoint: item.checkpoint,
    hash: row.hash,
    diff: row.diff,
    passed,
    checks,
  };
}

function scoreRoute(task: string, content: string, diff: string) {
  const spec = tasks.find((t) => t.id === task);
  const patch: Config = JSON.parse(content);
  check(spec && Object.keys(patch).length === Object.keys(spec.fields).length);
  for (const [field, choices] of Object.entries(spec.fields))
    check(choices.includes(patch[field]));
  const added = diff
    .split("\n")
    .filter((s) => s.startsWith("+") && !s.startsWith("+++"))
    .map((s) => s.slice(1))
    .join("\n");
  const applied: Config = JSON.parse(added);
  check(
    Object.keys(spec.fields).every((field) => applied[field] === patch[field]),
  );
  return oracle[task].map(({ name, input, expected }) => {
    const actual = handle(task, patch, input);
    const passed = Object.entries(expected).every(
      ([key, value]) => actual[key] === value,
    );
    return { name, input, expected, actual, passed };
  });
}

async function recheck(data: StudyData) {
  const { report, calls } = data.flash;
  check(calls.length === 22 && report.rows.length === calls.length);
  for (const [i, call] of calls.entries()) {
    const row = report.rows[i];
    check(
      call.index === i + 1 &&
        row.index === call.index &&
        row.finish === call.finish,
    );
    check((await sha(call.content)) === call.responseHash);
    if (call.index === 5) {
      check(
        call.finish === "turn_limit" &&
          call.content === "" &&
          row.invalid &&
          !row.passed &&
          row.checks.length === 0 &&
          !row.diff,
      );
      continue;
    }
    check(call.finish === "stop" && !row.invalid);
    let checks;
    if (row.panel === "routes") {
      checks = scoreRoute(row.task, call.content, row.diff);
    } else {
      const item = data.cases.find((c) => c.id === row.task);
      check(item && row.panel === "modules");
      const { edits } = JSON.parse(call.content) as {
        edits: { file: string; before: string; after: string }[];
      };
      const picks = item.modules.map(({ file, before, options }) => {
        const edit = edits.find((e) => e.file === file);
        check(edit && edit.before === before);
        return options.indexOf(edit.after);
      });
      const outcome = await repair(data, row.task, picks);
      check(outcome.diff === row.diff);
      checks = outcome.checks;
    }
    check(checks.length > 0 && checks.every((c) => c.passed) === row.passed);
    check((await digest(checks)) === (await digest(row.checks)));
  }
}

export async function studyRequest(
  data: StudyData,
  endpoint: string,
  body?: object,
): Promise<unknown> {
  if (endpoint === "study" && body === undefined) {
    await verify(data, "study");
    return data.study;
  }
  if (endpoint === "repairs" && body === undefined) {
    await verify(data, "cases");
    return data.cases;
  }
  if (endpoint === "repair") {
    if (
      !body ||
      Array.isArray(body) ||
      Object.keys(body).length !== 2 ||
      !("task" in body) ||
      !("picks" in body)
    )
      throw new Error("Expected a task and two picks.");
    await verify(data, "cases", "matrix");
    return repair(data, body.task, body.picks);
  }
  if (endpoint === "flash") {
    await verify(data, "flash");
    if (body !== undefined) {
      if (!body || Array.isArray(body) || Object.keys(body).length)
        throw new Error("Recheck accepts no input.");
      await verify(data, "cases", "matrix");
      await recheck(data);
    }
    return data.flash;
  }
  return undefined;
}
