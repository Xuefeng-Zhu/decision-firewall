import { cases, grade } from "../code-study/index.ts";
import { tasks } from "../code-study/tasks.ts";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

// Return only predeclared strings and indexes. Clients cannot submit source,
// filenames, command lines or test criteria to this route.
export function repairCases() {
  return cases.map((c) => {
    const modules = Object.entries(tasks[c.id].allowed).map(
      ([key, options]) => {
        const file = "src/" + key;
        const before = c.files[file]
          .split("\n")
          .find((s) => s.trim().startsWith("throw "))!
          .trim();
        return { file, before, options: options as readonly string[] };
      },
    );
    const proof = JSON.parse(
      readFileSync(
        new URL(
          "../code-study/history/" + c.id + "/proof.json",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    return {
      id: c.id,
      title: c.title,
      incident: c.incident,
      decision: c.decision,
      checkpoint: c.checkpoint,
      modules,
      sources: c.files,
      commit: String(proof.commit),
      editCommit: String(proof.editCommit),
      transcriptSha256: String(proof.transcriptSha256),
    };
  });
}
export async function runRepair(task: unknown, picks: unknown) {
  const exercise = repairCases().find((t) => t.id === task);
  if (
    !exercise ||
    !Array.isArray(picks) ||
    picks.length !== 2 ||
    picks.some(
      (i, k) =>
        !Number.isInteger(i) ||
        i < 0 ||
        i >= exercise.modules[k].options.length,
    )
  )
    return null;
  const edits = exercise.modules.map(({ file, before, options }, i) => ({
    file,
    before,
    after: options[picks[i]],
  }));
  const outcome = await grade(exercise.id, JSON.stringify({ edits }));
  if (outcome.error || outcome.checks.length !== 4)
    throw new Error("Incomplete execution");
  return {
    ...outcome,
    hash: createHash("sha256").update(outcome.diff).digest("hex"),
    id: exercise.id,
    checkpoint: exercise.checkpoint,
  };
}
