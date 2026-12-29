import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { json } from "../experiments/protocol.ts";
import { collect } from "./client.mjs";
import { plan, probe } from "./plan.mjs";
import { summarize, inspect, ready } from "./report.mjs";
const [mode, label, consent] = process.argv.slice(2);
const captured = mode === "--freeze-unavailable" || !label;
if (!captured && !/^[a-z0-9][a-z0-9_-]{0,45}$/.test(label))
  throw Error("Choose a new study name");
const dir = captured ? "cloud/snapshot" : join(".local", "cloud", label);
const canary = captured ? "cloud/preflight" : join(dir, "preflight");
const save = (file, data) =>
  writeFileSync(join(dir, file), json(data), { flag: "wx" });
const blueprint = plan();
if (mode === "--run" || mode === "--freeze-unavailable") {
  if (mode === "--run") {
    assert(
      label && consent === "--allow-free-synthetic",
      "Explicit free synthetic permission required",
    );
    const frozen = JSON.parse(readFileSync("cloud/snapshot/plan.json", "utf8"));
    assert.deepEqual(blueprint, frozen);
    mkdirSync(".local/cloud", { recursive: true });
  } else assert(!ready(inspect(canary, probe)));
  mkdirSync(dir, { mode: 0o700 });
  save("plan.json", blueprint);
  if (!captured) {
    collect(canary, probe);
    if (ready(inspect(canary, probe)))
      for (const [i, c] of blueprint.calls.entries()) {
        const call = join(dir, "call-" + String(i + 1).padStart(2, "0"));
        collect(call, c.request);
        if (inspect(call, c.request).status !== "returned") break;
      }
  }
  save("report.json", await summarize(dir, canary));
} else assert.equal(mode, "--audit");
const actual = await summarize(dir, canary);
assert.equal(readFileSync(join(dir, "report.json"), "utf8"), json(actual));
console.log("Matched protocol and evidence verified", actual.planHash);
console.log(
  "Cloud preflight",
  actual.preflight.status,
  actual.preflight.http,
  actual.preflight.error ?? "",
);
console.table(actual.panels);
