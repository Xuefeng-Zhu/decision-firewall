import { readFileSync } from "node:fs";
import { audit } from "../experiments/audit.ts";
import type { Assessment } from "../experiments/score.ts";
import type { Call } from "../experiments/protocol.ts";
import { tasks } from "../experiments/tasks.ts";

// Recompute all checks against the preserved first replies. No model needed.
export function study() {
  const summary = audit("measured");
  const read = (file: string) =>
    JSON.parse(
      readFileSync(
        new URL("../experiments/measured/" + file, import.meta.url),
        "utf8",
      ),
    );
  const plan = read("plan.json");
  const calls: Call[] = plan.protocol.calls;
  const results: Assessment[] = read("results.json");
  return {
    ...summary,
    plan: String(plan.hash),
    startedAt: String(plan.startedAt),
    rows: summary.rows.map((r) => ({
      ...r,
      prompts: calls
        .filter((c) => c.task === r.id)
        .sort(
          (a, b) =>
            Number(a.arm === "withMemory") - Number(b.arm === "withMemory"),
        )
        .map((c) => ({
          arm: c.arm,
          system: c.request.messages[0].content,
          user: c.request.messages[1].content,
        })),
      incident: tasks.find((t) => t.id === r.id)!.incident,
      before: results.find((t) => t.task === r.id && t.arm === "withoutMemory")!
        .tests,
      after: results.find((t) => t.task === r.id && t.arm === "withMemory")!
        .tests,
    })),
  };
}
