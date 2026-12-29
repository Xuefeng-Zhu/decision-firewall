import { open } from "node:fs/promises";
import { basename } from "node:path";
import { evaluate, readCase, type Candidate } from "../shared/cases.ts";
import {
  assess,
  parseEvidence,
  validatePolicy,
  type Assessment,
} from "../shared/assessment.ts";

async function load<T>(
  path: string,
  maxKiB: number,
  parse: (text: string) => T | Promise<T>,
) {
  const handle = await open(path, "r");
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > maxKiB * 1024)
      throw new Error("Expected a regular file of at most " + maxKiB + " KiB.");
    const bytes = await handle.readFile();
    return await parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch (error) {
    throw new Error(
      path + " — " + (error instanceof Error ? error.message : "Invalid JSON."),
    );
  } finally {
    await handle.close();
  }
}

function outcome(assessments: Assessment[]) {
  const verdict = assessments.some((a) => a.verdict === "failed")
    ? "failed"
    : assessments.some((a) => a.verdict === "incomplete")
      ? "incomplete"
      : "passed";
  return {
    verdict,
    code: verdict === "passed" ? 0 : verdict === "failed" ? 1 : 2,
  };
}

async function checkPolicy([policyFile, ...files]: string[]) {
  if (!policyFile || !files.length)
    throw new Error(
      "Usage: node --import tsx scripts/check-review.ts policy.json evidence.json [more.json ...]",
    );
  const policy = validatePolicy(await load(policyFile, 512, parseEvidence));
  const assessments: (Assessment & { file: string })[] = [];
  for (const file of files) {
    assessments.push({
      file,
      ...assess(policy, await load(file, 512, parseEvidence)),
    });
  }
  const { verdict, code } = outcome(assessments);
  console.log(JSON.stringify({ verdict, assessments }, null, 2));
  return code;
}

async function appendRun([reviewFile, ...files]: string[]) {
  if (!reviewFile || files.length < 1 || files.length > 6)
    throw new Error(
      "Usage: node --import tsx scripts/check-review.ts --review exported-review.json evidence.json [up to 5 more files]",
    );
  const review = await load(reviewFile, 5 * 1024, readCase);
  const candidates: Candidate[] = [];
  for (const file of files) {
    candidates.push({
      label: basename(file),
      evidence: await load(file, 512, parseEvidence),
    });
  }
  const output = JSON.stringify(await evaluate(review, candidates));
  // Replay the exact bytes before emitting any output for the browser to import.
  const checked = await readCase(output);
  const run = checked.runs.at(-1)!;
  const { verdict, code } = outcome(run.candidates.map((c) => c.assessment));
  console.error(
    `Policy v${checked.revisions.length} · run ${checked.runs.length} · ${verdict} (exit ${code})`,
  );
  for (const { label, assessment } of run.candidates) {
    const passed = assessment.results.filter((r) => r.status === "pass").length;
    console.error(
      `${JSON.stringify(label)} · ${assessment.verdict} · ${passed}/${assessment.results.length} checks passed`,
    );
  }
  process.stdout.write(output);
  return code;
}

const args = process.argv.slice(2);
const reviewMode = args[0] === "--review";
try {
  process.exitCode = reviewMode
    ? await appendRun(args.slice(1))
    : await checkPolicy(args);
} catch (error) {
  const message =
    error instanceof Error ? error.message : "Unable to check evidence.";
  if (reviewMode)
    console.error("Invalid review input (exit 2) · " + JSON.stringify(message));
  else
    console.log(
      JSON.stringify({ verdict: "invalid", error: message }, null, 2),
    );
  process.exitCode = 2;
}
if (reviewMode)
  console.error("Exit codes · 0 passed · 1 failed · 2 incomplete or invalid");
