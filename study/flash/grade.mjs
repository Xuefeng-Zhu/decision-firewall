// Offline evaluator. Only the messages are reused from the cloud snapshot.
// The model and other provider-specific request settings in it are not evidence
// about how a Mistral response was generated.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  json,
  protocol,
  sha,
  read,
  route,
} from "../../experiments/protocol.ts";
import { parsePatch, score, diff, signP } from "../../experiments/score.ts";
import { tasks } from "../../experiments/tasks.ts";

const model = "mistral-5-flash";
export function validatedPlan() {
  const snapshot = readFileSync(
    new URL("../../cloud/snapshot/plan.json", import.meta.url),
  );
  const planHash = sha(snapshot);
  assert.equal(
    planHash,
    "78297cab006e6a1c02f1a1732bcb69101702377cd5dc654f5618d542af99634a",
  );
  const plan = JSON.parse(snapshot);
  assert.equal(plan.calls.length, 22);
  assert.equal(sha(json(protocol())), plan.v2);
  const study = (path) =>
    readFileSync(new URL("../../code-study/" + path, import.meta.url));
  const manifest = study("freeze.json");
  assert.equal(sha(manifest), plan.modules);
  for (const [path, pin] of Object.entries(JSON.parse(manifest).sha256))
    assert.equal(sha(study(path)), pin, "Changed study file " + path);

  return { plan, planHash };
}

const { plan, planHash } = validatedPlan();
const calls = plan.calls.map(({ panel, task, arm, request }, i) => ({
  index: i + 1,
  panel,
  task,
  arm,
  requestHash: sha(JSON.stringify(request.messages)),
}));
const filename = (n) => "call-" + String(n).padStart(2, "0") + ".json";

function validate(call, text) {
  const record = JSON.parse(text);
  const label = filename(call.index);
  for (const [key, value] of Object.entries(call))
    assert(record?.[key] === value, label + " incorrect " + key);
  assert(
    ["returned", "unavailable"].includes(record.status),
    label + " invalid status",
  );
  assert(
    typeof record.model === "string" &&
      ["mistral-5-0-flash", model].includes(record.model),
    label + " unconfirmed model",
  );
  assert(
    typeof record.content === "string" && typeof record.finish === "string",
    label + " malformed response",
  );
  assert(
    record.usage &&
      typeof record.usage === "object" &&
      !Array.isArray(record.usage),
    label + " invalid usage",
  );
  assert(
    record.error === null || typeof record.error === "string",
    label + " invalid error",
  );
  assert(
    record.status !== "returned" || record.error === null,
    label + " inconsistent status",
  );
  return record;
}

// Only an entire single Markdown block with optional lower-case json label.
// No extraction of JSON out of explanatory prose and no retries.
function unfence(content) {
  const match =
    /^[ \t\r\n]*\x60{3}(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n\x60{3}[ \t\r\n]*$/.exec(
      content,
    );
  return match && !match[1].includes("\x60\x60\x60") ? match[1] : null;
}

const invalid = (error) => ({
  passed: false,
  invalid: true,
  error,
  checks: [],
  diff: "",
});
async function evaluate({ panel, task, finish, content }) {
  if (finish !== "stop") return invalid("Incomplete model output");
  if (panel === "modules") {
    const { grade } = await import("../../code-study/index.ts");
    const result = await grade(task, content);
    return { ...result, invalid: Boolean(result.error) };
  }
  const t = tasks.find((x) => x.id === task);
  assert(t && panel === "routes");
  let patch;
  try {
    patch = parsePatch(t, content);
  } catch {
    return invalid("Invalid JSON route patch");
  }
  const observed = score(t, patch);
  return {
    passed: observed.ok,
    invalid: false,
    checks: observed.tests,
    diff: diff(t, { ...JSON.parse(read(route(t))), ...patch }),
  };
}

// Invert the small exact binomial tail for a two-sided 95% Clopper-Pearson
// interval on the fraction of discordant tasks favoring memory.
function lower(n, k) {
  if (!k) return 0;
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 60; i++) {
    const p = (lo + hi) / 2;
    let tail = 0,
      choose = 1;
    for (let j = 0; j <= n; j++) {
      if (j >= k) tail += choose * p ** j * (1 - p) ** (n - j);
      choose = (choose * (n - j)) / (j + 1);
    }
    if (tail < 0.025) lo = p;
    else hi = p;
  }
  return (lo + hi) / 2;
}

function summarize(rows) {
  const pairs = [];
  const excluded = [];
  for (const task of new Set(rows.map((r) => r.task))) {
    const pair = rows.filter((r) => r.task === task);
    const a = pair.find((r) => r.arm === "withoutMemory");
    const b = pair.find((r) => r.arm === "withMemory");
    assert(pair.length === 2 && a && b);
    if (a.status !== "returned" || b.status !== "returned") {
      excluded.push({ task, withoutMemory: a.status, withMemory: b.status });
    } else {
      pairs.push({ task, withoutMemory: a.passed, withMemory: b.passed });
    }
  }
  const n = pairs.length;
  const gains = pairs.filter((p) => !p.withoutMemory && p.withMemory).length;
  const losses = pairs.filter((p) => p.withoutMemory && !p.withMemory).length;
  const both = pairs.filter((p) => p.withoutMemory && p.withMemory).length;
  const discordant = gains + losses;
  const count = (status) => rows.filter((r) => r.status === status).length;
  return {
    planned: rows.length / 2,
    complete: n,
    incomplete: excluded.length,
    returned: count("returned"),
    unavailable: count("unavailable"),
    missing: count("missing"),
    invalidAttempts: rows.filter((r) => r.invalid).length,
    without: n ? losses + both : null,
    with: n ? gains + both : null,
    difference: n ? (gains - losses) / n : null,
    gains,
    losses,
    both,
    neither: n - both - discordant,
    discordant,
    signP: discordant ? signP(gains, losses) : null,
    gainShare95: discordant
      ? [lower(discordant, gains), 1 - lower(discordant, losses)]
      : null,
    pairs,
    excluded,
  };
}
const panels = (rows) =>
  Object.fromEntries(
    ["routes", "modules"].map((name) => [
      name,
      summarize(rows.filter((r) => r.panel === name)),
    ]),
  );

// Map of filename to exact UTF-8 text. Validation runs before any proposal is
// evaluated. Missing records and unavailable infrastructure have no verdict.
export async function report(files) {
  const names = new Set(calls.map((c) => filename(c.index)));
  for (const name of files.keys())
    assert(names.has(name), "Unexpected trial file");
  const records = calls.map((call) => {
    const text = files.get(filename(call.index));
    return text === undefined
      ? null
      : { raw: validate(call, text), fileHash: sha(text) };
  });
  const rows = [],
    alternatives = [];
  for (const call of calls) {
    const record = records[call.index - 1];
    if (!record) {
      rows.push({ ...call, status: "missing", passed: null });
      continue;
    }
    const { raw, fileHash } = record;
    const { status, model, finish, usage } = raw;
    const row = { ...call, status, model, finish, usage, fileHash };
    if (status === "unavailable") {
      rows.push({ ...row, passed: null, error: raw.error });
      continue;
    }
    rows.push({ ...row, ...(await evaluate(raw)) });
    const content = finish === "stop" ? unfence(raw.content) : null;
    if (content !== null)
      alternatives.push({ ...row, ...(await evaluate({ ...raw, content })) });
  }
  const adjusted = rows.map(
    (row) => alternatives.find((alt) => alt.index === row.index) ?? row,
  );
  const firstGap = rows.findIndex((row) => row.status !== "returned");
  return {
    model,
    planHash,
    routeProtocolHash: plan.v2,
    moduleManifestHash: plan.modules,
    settings:
      "Only the ordered messages are bound by requestHash. Model identity and finish status come from the supplied records.",
    primary:
      "Raw outputs. A stop and all held-out checks are required. Invalid and truncated attempts fail. Only complete pairs contribute to pass counts and differences.",
    uncertainty:
      "With minus without, divided by complete pairs. Exact two-sided sign test on discordant tasks. gainShare95 is a conditional Clopper-Pearson interval for the share of gains among discordances. Null when none. Small purposive panels, no population or causal claim.",
    observedModels: [
      ...new Set(
        rows.filter((r) => r.status === "returned").map((r) => r.model),
      ),
    ],
    callsAfterGap:
      firstGap < 0
        ? []
        : rows
            .slice(firstGap + 1)
            .filter((r) => r.status !== "missing")
            .map((r) => r.index),
    panels: panels(rows),
    rows,
    fenceSensitivity: {
      rule: "Secondary only. Strip one full-response Markdown fence, unlabeled or json. Leave all other output unchanged. Rows below contain only rescored attempts.",
      panels: panels(adjusted),
      rows: alternatives,
    },
  };
}
