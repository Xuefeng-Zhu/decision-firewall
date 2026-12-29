import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { model, canonical, eligible, url } from "./client.mjs";
import { plan, probe, panelNames } from "./plan.mjs";
import { sha, json } from "../experiments/protocol.ts";

export function parseStream(raw) {
  const frames = raw
    .split(/\r?\n/)
    .filter((l) => l.startsWith("data:"))
    .map((l) => l.slice(5).trim());
  if (frames.at(-1) !== "[DONE]") throw Error("Stream incomplete");
  const chunks = frames.slice(0, -1).map((s) => JSON.parse(s));
  const ids = [...new Set(chunks.map((c) => c.model).filter(Boolean))];
  if (
    ids.length !== 1 ||
    ![model, canonical, "deepseek-v4.1-flash-1214"].includes(ids[0]) ||
    chunks.some((c) => c.error)
  )
    throw Error("Unconfirmed provider model or failed stream");
  const usage = chunks.findLast((x) => x.usage)?.usage;
  if (
    !Number.isInteger(usage?.prompt_tokens) ||
    !Number.isInteger(usage?.completion_tokens)
  )
    throw Error("Missing usage");
  const choices = chunks.flatMap((c) => c.choices ?? []);
  const finish = choices.findLast((c) => c.finish_reason)?.finish_reason;
  if (!["stop", "length"].includes(finish))
    throw Error("No terminal model result");
  return {
    providerModel: ids[0],
    usage,
    finish,
    content: choices.map((c) => c.delta?.content ?? "").join(""),
  };
}

export function inspect(dir, request) {
  const read = (f) => readFileSync(join(dir, f), "utf8");
  const meta = JSON.parse(read("meta.json"));
  const catalog = existsSync(join(dir, "catalog.json"))
    ? JSON.parse(read("catalog.json"))
    : null;
  assert.equal(meta.url, url);
  const base = {
    http: meta.http,
    checkedAt: meta.checkedAt ?? null,
    sentAt: meta.sentAt ?? null,
    receivedAt: meta.receivedAt ?? null,
  };
  if (meta.sentAt) {
    assert(eligible(catalog));
    assert.equal(meta.version, "opencode v2.6.7");
    assert.deepEqual(JSON.parse(read("request.json")), request);
    const gap = Date.parse(meta.sentAt) - Date.parse(meta.checkedAt);
    assert(gap >= 0 && gap <= 45000);
  }
  const raw = existsSync(join(dir, "response.sse"))
    ? read("response.sse")
    : null;
  if (raw !== null) base.responseSha256 = sha(raw);
  if (meta.error || !meta.sentAt || meta.http !== 200 || raw === null)
    return {
      ...base,
      status: "unavailable",
      error: meta.cliErrors?.[0] ?? meta.error ?? "No completed response",
    };
  try {
    const result = parseStream(raw);
    if (meta.costs?.length !== 1 || meta.costs[0] !== 0)
      return { ...base, status: "unavailable", error: "Zero cost unconfirmed" };
    return { ...base, status: "returned", ...result };
  } catch (e) {
    return { ...base, status: "unavailable", error: e.message };
  }
}
export function ready(probeResult) {
  if (probeResult.status !== "returned" || probeResult.finish !== "stop")
    return false;
  try {
    return JSON.parse(probeResult.content).answer === 4;
  } catch {
    return false;
  }
}
export function pairs(rows) {
  const panels = {};
  for (const panel of panelNames) {
    const entries = rows.filter((x) => x.panel === panel);
    const complete = [...new Set(entries.map((x) => x.task))]
      .map((t) => entries.filter((x) => x.task === t))
      .filter((p) => p.length === 2 && p.every((a) => a.status === "returned"));
    const wins = (arm) =>
      complete.filter((p) => p.find((a) => a.arm === arm).passed).length;
    const gains = complete.filter((p) =>
      p.every((a) => a.passed === (a.arm === "withMemory")),
    ).length;
    const losses = complete.filter((p) =>
      p.every((a) => a.passed === (a.arm === "withoutMemory")),
    ).length;
    panels[panel] = {
      planned: entries.length / 2,
      unavailable: entries.filter((x) => x.status === "unavailable").length,
      unattempted: entries.filter((x) => x.status === "not sent").length,
      complete: complete.length,
      without: complete.length ? wins("withoutMemory") : null,
      with: complete.length ? wins("withMemory") : null,
      gains,
      losses,
    };
  }
  return panels;
}

export async function summarize(dir, preflight) {
  const blueprint = plan();
  assert.deepEqual(
    JSON.parse(readFileSync(join(dir, "plan.json"), "utf8")),
    blueprint,
  );
  const check = inspect(preflight, probe);
  const observed = new Set(
    readdirSync(dir).filter((name) => name.startsWith("call-")),
  );
  const rows = [];
  let stopped = !ready(check);
  for (const [i, c] of blueprint.calls.entries()) {
    const { panel, task, arm, request } = c;
    const key = "call-" + String(i + 1).padStart(2, "0");
    if (!observed.delete(key)) {
      assert(stopped, "Missing first attempt");
      rows.push({ panel, task, arm, status: "not sent" });
      continue;
    }
    assert(!stopped, "Unexpected call after an unavailable attempt");
    const result = inspect(join(dir, key), request);
    if (result.status !== "returned") {
      stopped = true;
      rows.push({ panel, task, arm, ...result });
      continue;
    }
    const value = { panel, task, arm, ...result, passed: false };
    if (result.finish === "length") value.error = "Budget exhausted";
    else if (panel === "modules") {
      const { grade } = await import("../code-study/index.ts");
      Object.assign(value, await grade(task, result.content));
    } else {
      const { parsePatch, score, diff } =
        await import("../experiments/score.ts");
      const { tasks } = await import("../experiments/tasks.ts");
      const t = tasks.find((t) => t.id === task);
      let patch = null;
      try {
        patch = parsePatch(t, result.content);
      } catch {
        value.error = "Invalid model patch";
      }
      const graded = score(t, patch);
      Object.assign(value, {
        passed: graded.ok,
        checks: graded.tests,
        diff: graded.applied ? diff(t, graded.applied) : "",
      });
    }
    rows.push(value);
  }
  assert.equal(observed.size, 0);
  return {
    planHash: sha(json(blueprint)),
    preflight: check,
    panels: pairs(rows),
    rows,
  };
}
