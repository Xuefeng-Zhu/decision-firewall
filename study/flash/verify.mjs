// Evidence replay only. No provider client, credentials or live commands.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { json, protocol, sha } from "../../experiments/protocol.ts";
import { verifyProvenance } from "../../scripts/check-provenance.mjs";
import { report, validatedPlan } from "./grade.mjs";

const pin = "05667c8810626c8dadbbd829df6da011ad27e2a44556d7635e7af9df0455bfcb";
const filename = (n) => "call-" + String(n).padStart(2, "0") + ".json";

/** Verify the sealed evidence and return its UTF-8 files by exact basename. */
export function readEvidence(dir = join(import.meta.dirname, "run")) {
  const manifest = readFileSync(join(import.meta.dirname, "manifest.json"));
  assert.equal(sha(manifest), pin, "Flash manifest changed");
  const { sha256 } = JSON.parse(manifest);
  const files = new Map();
  for (const item of readdirSync(dir, { withFileTypes: true })) {
    assert(
      item.isFile() && Object.hasOwn(sha256, item.name),
      "Unlisted Flash file",
    );
    const bytes = readFileSync(join(dir, item.name));
    assert.equal(
      sha(bytes),
      sha256[item.name],
      "Flash evidence changed: " + item.name,
    );
    files.set(item.name, bytes.toString("utf8"));
  }
  assert.equal(files.size, 25, "Missing Flash evidence");
  return files;
}

function verifyControls(controls, run) {
  assert.equal(run.model, "mistral-5-flash");
  assert.equal(run.cli, "vibe 3.2.9");
  assert.deepEqual(controls, {
    model: "mistral-5-0-flash",
    provider: "mistral",
    temperature: 1,
    thinking: "off",
    extraInstructionsSHA256:
      "14e28d41b14f85fcfed14598370317435ef282bb23412c7821a3be3c7d9eb298",
    limits: { max_turns: 1, max_price: 0, max_tokens: 8192, time_limit_s: 100 },
    settings: {
      include_project_context: false,
      enable_subagents: false,
      enable_mcp: false,
      enable_connectors: false,
      enable_telemetry: false,
      agent_max_output_tokens: 4096,
      output_limit_retries: 0,
      api_retry_max_elapsed_time: 0,
      disabled_skills: ["*"],
    },
    toolDescriptionSize: 10594,
  });
  for (const [key, value] of Object.entries({
    ...controls.settings,
    disabled_tools: ["*"],
  }))
    assert(
      run.config.split("\n").includes(key + " = " + JSON.stringify(value)),
      "Protocol control mismatch: " + key,
    );
  const arg = (key) => run.args[run.args.indexOf("--" + key) + 1];
  assert.equal(arg("model"), run.model);
  assert.equal(arg("thinking"), controls.thinking);
  assert.equal(arg("disabled-tools"), "*");
  for (const [key, limit] of Object.entries(controls.limits))
    assert.equal(
      arg(key.replace(/_s$/, "").replaceAll("_", "-")),
      String(limit),
    );
}

// Compare ordered prompts with the frozen messages. Independently rebuild the
// route and module inputs to bind the decision text to its original source.
async function verifyPrompts(run) {
  const { plan, planHash } = validatedPlan();
  assert.equal(run.planHash, planHash);
  assert.equal(run.calls.length, 22);
  const routes = protocol().calls;
  const order = verifyProvenance();
  // Importing the module cases reads and verifies all three Entire bundles.
  const { cases } = await import("../../code-study/index.ts");
  const checkpoints = new Set([
    order.checkpoint,
    ...cases.map((t) => t.checkpoint),
  ]);
  assert.equal(checkpoints.size, 4);
  for (const [
    i,
    {
      panel,
      task,
      arm,
      request: { messages },
    },
  ] of plan.calls.entries()) {
    const call = run.calls[i];
    assert.deepEqual(call, {
      index: i + 1,
      panel,
      task,
      arm,
      messages,
      requestHash: sha(JSON.stringify(messages)),
    });
    const memory = arm === "withMemory";
    const prompt = call.messages[1].content;
    if (panel === "routes") {
      assert.deepEqual(messages, routes[i].request.messages);
      if (task === "confirm" && memory)
        assert(prompt.endsWith("\nRecorded decision: " + order.rationale));
    } else {
      const t = cases.find((x) => x.id === task);
      assert(t);
      const visible = [
        t.incident,
        ...Object.entries(t.files).map(([file, body]) => file + "\n" + body),
        t.instructions,
      ].join("\n\n");
      assert(!visible.includes(t.decision) && !visible.includes(t.checkpoint));
      assert.equal(
        prompt,
        visible + "\nRecorded decision: " + (memory ? t.decision : "(none)"),
      );
    }
    if (i % 2 === 1) {
      const previous = run.calls[i - 1];
      assert.equal(previous.task, task);
      assert.notEqual(previous.arm, arm);
      assert.deepEqual(previous.messages[0], call.messages[0]);
      assert.equal(
        previous.messages[1].content.split("\nRecorded decision: ")[0],
        prompt.split("\nRecorded decision: ")[0],
      );
    }
  }
}

function verifyRecords(files, run, controls) {
  const protocolHash = sha(files.get("protocol.json"));
  const sessions = new Set();
  const records = new Map();
  let end = 0;
  for (const { index, task, panel, arm, requestHash } of run.calls) {
    const name = filename(index);
    const raw = files.get(name);
    const row = JSON.parse(raw);
    for (const [key, expected] of Object.entries({
      index,
      task,
      panel,
      arm,
      requestHash,
      protocolHash,
      requested: run.model,
      model: controls.model,
      provider: controls.provider,
      cli: "3.2.9",
      steps: 1,
      status: "returned",
      error: null,
      responseHash: sha(row.content),
    }))
      assert.equal(row[key], expected, name + " " + key);
    assert.equal(row.context.skills, 0);
    assert.equal(row.context.tools, controls.toolDescriptionSize);
    for (const hash of [row.sessionHash, row.exportHash, row.stdoutHash])
      assert.match(hash, /^[a-f0-9]{64}$/);
    assert(!sessions.has(row.sessionHash));
    sessions.add(row.sessionHash);
    const start = Date.parse(row.startedAt);
    assert(start >= end);
    end = Date.parse(row.endedAt);
    assert(end >= start);
    for (const amount of Object.values(row.usage))
      assert(Number.isSafeInteger(amount) && amount >= 0);
    assert.equal(
      row.usage.input_tokens + row.usage.output_tokens,
      row.usage.total_tokens,
    );
    assert(row.usage.cached_input_tokens <= row.usage.input_tokens);
    // The first four records predate the optional denial array.
    if (index === 5) {
      assert.deepEqual(row.denied, [
        {
          tool: "file_system.read_file",
          input: { filePath: "routes/return.json", offset: null, limit: 2000 },
          status: "failed",
          decision: "skip",
        },
      ]);
      assert.equal(row.content, "");
      assert.equal(row.outcome, "turn_limit");
      assert.equal(row.finish, "turn_limit");
      assert.equal(row.stopReason, "limit");
      assert.equal(row.generationStatus, null);
    } else {
      assert.deepEqual(row.denied, index < 5 ? undefined : []);
      assert.equal(row.outcome, "finished");
      assert.equal(row.finish, "stop");
      assert.equal(row.stopReason, null);
      assert.equal(row.generationStatus, "completed");
    }
    records.set(name, raw);
  }
  return records;
}

/** Read the sealed run and return its fully recomputed, byte-matched report. */
export async function verifyFlash(dir = join(import.meta.dirname, "run")) {
  const files = readEvidence(dir);
  const controls = JSON.parse(files.get("controls.json"));
  const run = JSON.parse(files.get("protocol.json"));
  verifyControls(controls, run);
  const records = verifyRecords(files, run, controls);
  await verifyPrompts(run);
  const result = await report(records);
  assert(
    json(result) === files.get("report.json"),
    "Replayed Flash report differs from the archive",
  );
  for (const row of result.rows) {
    if (row.panel !== "routes" || row.invalid) continue;
    const additions = row.diff
      .split("\n")
      .filter((l) => l.startsWith("+") && !l.startsWith("+++"))
      .map((l) => l.slice(1))
      .join("\n");
    assert.deepEqual(
      JSON.parse(additions),
      JSON.parse(JSON.parse(records.get(filename(row.index))).content),
    );
  }
  return result;
}

if (import.meta.main) {
  const result = await verifyFlash();
  console.log("Verified 25 files, 4 Entire histories and 22 first attempts.");
  for (const [panel, p] of Object.entries(result.panels))
    console.log(
      panel,
      "without",
      p.without + "/" + p.complete,
      "with",
      p.with + "/" + p.complete,
      "paired p =",
      p.signP,
    );
  console.log(
    result.rows.reduce((n, r) => n + r.checks.length, 0),
    "check results replayed. Call 5 returned no patch and counts as a failure.",
  );
}
