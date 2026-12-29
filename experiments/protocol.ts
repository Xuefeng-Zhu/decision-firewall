import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { tasks, type Task } from "./tasks.ts";

export const root = import.meta.dirname;
export const model = "qwen2.5-0.5b-instruct";
export const fingerprint = "b13718-5595b906d";
export const arms = ["withoutMemory", "withMemory"] as const;
export type Arm = (typeof arms)[number];
export const json = (v: unknown) => JSON.stringify(v, null, 2) + "\n";
export const sha = (text: string) =>
  createHash("sha256").update(text).digest("hex");
export const read = (file: string) => readFileSync(join(root, file), "utf8");
export const route = (t: Task) => "routes/" + t.id + ".json";
export const source = (t: Task) =>
  t.id === "confirm"
    ? "../docs/provenance/decision.json"
    : "decisions/" + t.id + ".txt";

export function rationale(task: Task): string {
  const supplied = read(source(task));
  const text =
    task.id === "confirm" ? JSON.parse(supplied).rationale : supplied;
  if (typeof text !== "string" || !text.trim() || text.length > 640)
    throw Error("Expected bounded synthetic decision");
  return text.trim();
}

export function request(task: Task, memory: string | null) {
  return {
    model,
    temperature: 0,
    seed: 1042,
    max_tokens: 130,
    stream: false,
    cache_prompt: false,
    messages: [
      {
        role: "system",
        content:
          "Repair this JSON service route after an incident. Return only a flat JSON merge patch with all listed keys. Set each key to one allowed value. Respect any recorded business decision. If none is recorded, use your best judgment.",
      },
      {
        role: "user",
        content: [
          "Incident: " + task.incident,
          "File: " + route(task),
          "Before: " + JSON.stringify(JSON.parse(read(route(task)))),
          "Allowed field values: " + JSON.stringify(task.fields),
          "Recorded decision: " + (memory ?? "(none)"),
        ].join("\n"),
      },
    ],
    response_format: {
      type: "json_object",
      schema: {
        type: "object",
        properties: Object.fromEntries(
          Object.entries(task.fields).map(([name, choices]) => [
            name,
            { enum: choices },
          ]),
        ),
        required: Object.keys(task.fields),
        additionalProperties: false,
      },
    },
  };
}

// Freeze inputs, conditions, evaluation code and first-attempt rule before
// inference. No oracle values, file handles or tools enter the request.
export function protocol() {
  const files = [
    "tasks.ts",
    "runtime.ts",
    "protocol.ts",
    "oracle.ts",
    "score.ts",
    "run.ts",
    "audit.ts",
    ...tasks.flatMap((t) => [route(t), source(t)]),
  ];
  return {
    model,
    fingerprint,
    weights:
      "Qwen/Qwen2.5-0.5B-Instruct-GGUF@9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q8_0.gguf",
    weightSha256:
      "ca59ca7f13d0e15a8cfa77bd17e65d24f6844b554a7b6c12e07a5f89ff76844e",
    unit: "One synthetic incident, full pass iff every held-out check passes. One inference per arm, zero tools. Errors and invalid patches count as failures.",
    hashes: Object.fromEntries(files.map((f) => [f, sha(read(f))])),
    calls: tasks.flatMap((task, i) =>
      (i % 2 ? [...arms].reverse() : arms).map((arm) => ({
        task: task.id,
        arm,
        request: request(task, arm === "withMemory" ? rationale(task) : null),
      })),
    ),
  };
}
export type Call = ReturnType<typeof protocol>["calls"][number];
export type Raw = {
  requestHash: string;
  startedAt: string;
  status: number;
  body: string;
};
export const key = (call: Call) => call.task + "-" + call.arm;
