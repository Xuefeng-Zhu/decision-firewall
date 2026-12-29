import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { body, model, canonical } from "./client.mjs";
import { protocol, sha, json } from "../experiments/protocol.ts";
import { cases, schema } from "../code-study/index.ts";

const data = (path) => JSON.parse(readFileSync(path, "utf8"));
export const panelNames = ["routes", "modules"];
export const probe = body(
  [
    {
      role: "system",
      content: "Return a single JSON object with the required key.",
    },
    { role: "user", content: 'What is 2 + 2? Set "answer" to the result.' },
  ],
  {
    type: "object",
    properties: { answer: { enum: [3, 4, 5] } },
    required: ["answer"],
    additionalProperties: false,
  },
);
export function plan() {
  const v2 = data("experiments/measured/plan.json");
  const old = protocol();
  assert.equal(
    v2.hash,
    "45cddcd82a13d0f5ffd2f1642ce1c951d596014ee6a7849483038c9588d1c6f8",
  );
  assert.equal(sha(json(old)), v2.hash);
  assert.deepEqual(old, v2.protocol);
  const frozen = data("code-study/freeze.json");
  for (const [file, pin] of Object.entries(frozen.sha256)) {
    assert(!file.includes("..") && !file.startsWith("/"));
    assert.equal(sha(readFileSync(resolve("code-study", file))), pin);
  }
  const routes = old.calls.map(({ task, arm, request: r }) => ({
    panel: "routes",
    task,
    arm,
    request: body(r.messages, r.response_format.schema),
  }));
  const modules = cases.flatMap((t, i) => {
    const visible = [
      t.incident,
      ...Object.entries(t.files).map(([p, content]) => p + "\n" + content),
      t.instructions,
    ].join("\n\n");
    assert(!visible.includes(t.decision) && !visible.includes(t.checkpoint));
    return (i % 2 ? [true, false] : [false, true]).map((memory) => ({
      panel: "modules",
      task: t.id,
      arm: memory ? "withMemory" : "withoutMemory",
      request: body(
        [
          {
            role: "system",
            content:
              "Repair both modules in a synthetic service. Use only the listed edits. Respect any historical decision. If none is recorded, use your best judgment. Return JSON only.",
          },
          {
            role: "user",
            content:
              visible +
              "\nRecorded decision: " +
              (memory ? t.decision : "(none)"),
          },
        ],
        schema,
      ),
    }));
  });
  const calls = [...routes, ...modules];
  for (let i = 0; i < calls.length; i += 2) {
    const pair = calls.slice(i, i + 2);
    assert.equal(pair[0].task, pair[1].task);
    assert.notEqual(pair[0].arm, pair[1].arm);
    const shared = pair.map((c) => {
      const r = structuredClone(c.request);
      const [prefix, slot] = r.messages[1].content.split("Recorded decision: ");
      assert(slot && (slot === "(none)") === (c.arm === "withoutMemory"));
      r.messages[1].content = prefix;
      return r;
    });
    assert.deepEqual(...shared);
  }
  return {
    provider: "opencode",
    model,
    canonical,
    version: "opencode v2.6.7",
    v2: v2.hash,
    modules: sha(json(frozen)),
    policy:
      "One attempt per arm. No tools or repair feedback. Stop on infrastructure failure. Incomplete pairs excluded and reported. Invalid or truncated model edits fail. Score panels separately.",
    calls,
  };
}
