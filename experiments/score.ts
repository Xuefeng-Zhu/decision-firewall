import { isDeepStrictEqual } from "node:util";
import type { Task, Config } from "./tasks.ts";
import { tasks } from "./tasks.ts";
import { oracle } from "./oracle.ts";
import { handle } from "./runtime.ts";
import {
  json,
  read,
  route,
  model,
  fingerprint,
  sha,
  rationale,
  key,
  type Call,
  type Raw,
} from "./protocol.ts";

export function parsePatch(task: Task, content: string): Config {
  if (content.length > 512) throw Error("Patch too large");
  const patch = JSON.parse(content);
  if (!patch || typeof patch !== "object" || Array.isArray(patch))
    throw Error("Not an object");
  if (
    Object.keys(patch).length !== Object.keys(task.fields).length ||
    !Object.entries(task.fields).every(
      ([name, choices]) =>
        Object.hasOwn(patch, name) && choices.includes(patch[name]),
    )
  )
    throw Error("Unexpected key or value");
  return patch;
}

// Compare only the operations the hidden case specifies. No raw patch fields
// participate in acceptance. Each check invokes a fresh simulated endpoint.
export function score(task: Task, patch: Config | null) {
  const before = JSON.parse(read(route(task)));
  const applied = patch ? { ...before, ...patch } : null;
  const tests = oracle[task.id].map(({ input, expected, name }) => {
    const actual = applied ? handle(task.id, applied, input) : null;
    const passed =
      actual !== null &&
      Object.entries(expected).every(([k, v]) =>
        isDeepStrictEqual(actual[k], v),
      );
    return { name, input, expected, actual, passed };
  });
  return {
    tests,
    passed: tests.filter((t) => t.passed).length,
    ok: tests.length > 0 && tests.every((t) => t.passed),
  };
}

export function diff(task: Task, applied: Config) {
  const file = route(task);
  const before = read(file).trimEnd().split("\n");
  const after = json(applied).trimEnd().split("\n");
  return (
    [
      "--- a/" + file,
      "+++ b/" + file,
      "@@ -1," + before.length + " +1," + after.length + " @@",
      ...before.map((l) => "-" + l),
      ...after.map((l) => "+" + l),
    ].join("\n") + "\n"
  );
}

export function assess(call: Call, raw: Raw) {
  const task = tasks.find((t) => t.id === call.task)!;
  if (raw.requestHash !== sha(json(call.request)))
    throw Error("Request mismatch");
  let patch: Config | null = null;
  let reason: string | null = null;
  if (raw.status !== 200) reason = "Inference error";
  else {
    const reply = JSON.parse(raw.body);
    if (reply.model !== model || reply.system_fingerprint !== fingerprint)
      throw Error("Unexpected model or runtime");
    if (
      reply.choices?.length !== 1 ||
      reply.choices[0].finish_reason !== "stop"
    )
      reason = "Incomplete response";
    else {
      try {
        patch = parsePatch(task, reply.choices[0].message.content);
      } catch {
        reason = "Invalid JSON merge patch";
      }
    }
  }
  const applied = patch ? { ...JSON.parse(read(route(task))), ...patch } : null;
  return {
    id: key(call),
    task: task.id,
    arm: call.arm,
    replyHash: sha(json(raw)),
    reason,
    patch,
    applied,
    ...score(task, patch),
  };
}
export type Assessment = ReturnType<typeof assess>;

// Exact two-sided paired sign test on discordant tasks, conditional on n.
// This tiny, purposive panel is descriptive; checks are not independent trials.
export function signP(gained: number, lost: number) {
  const n = gained + lost;
  let term = 1,
    tail = 1;
  for (let k = 1; k <= Math.min(gained, lost); k++) {
    term = (term * (n - k + 1)) / k;
    tail += term;
  }
  return Math.min(1, (2 * tail) / 2 ** n);
}

export function summarize(results: Assessment[]) {
  const rows = tasks.map((task) => {
    const pair = results.filter((r) => r.task === task.id);
    const a = pair.find((r) => r.arm === "withoutMemory"),
      b = pair.find((r) => r.arm === "withMemory");
    if (pair.length !== 2 || !a || !b) throw Error("Missing or duplicate arm");
    return {
      id: task.id,
      title: task.title,
      withoutMemory: a.ok,
      withMemory: b.ok,
      withoutPassed: a.passed,
      withPassed: b.passed,
      checks: a.tests.length,
      withoutPatch: a.patch ? JSON.stringify(a.patch) : a.reason!,
      withPatch: b.patch ? JSON.stringify(b.patch) : b.reason!,
      decision: rationale(task),
    };
  });
  const gained = rows.filter((r) => r.withMemory && !r.withoutMemory).length;
  const lost = rows.filter((r) => !r.withMemory && r.withoutMemory).length;
  const both = rows.filter((r) => r.withMemory && r.withoutMemory).length;
  return {
    model,
    tasks: rows.length,
    withoutMemory: lost + both,
    withMemory: gained + both,
    gained,
    lost,
    both,
    neither: rows.length - gained - lost - both,
    signP: signP(gained, lost),
    totalChecks: rows.reduce((n, r) => n + r.checks, 0),
    withoutChecks: rows.reduce((n, r) => n + r.withoutPassed, 0),
    withChecks: rows.reduce((n, r) => n + r.withPassed, 0),
    rows,
  };
}
