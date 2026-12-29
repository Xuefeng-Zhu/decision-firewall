import { readFile } from "node:fs/promises";
import type { History } from "../shared/model.ts";
import { assertHistory } from "../shared/verify.ts";

try {
  if (process.argv.length !== 3)
    throw new Error("Use npm run verify -- path/to/export.json");
  const value = JSON.parse(await readFile(process.argv[2], "utf8")) as History;
  if (
    !Array.isArray(value?.contracts) ||
    !Array.isArray(value?.runs) ||
    value.runs.length !== 1 ||
    value.contracts.length === 0 ||
    value.contracts.at(-1)?.hash !== value.runs[0]?.contractHash
  )
    throw new Error("Expected one run and its approval chain.");
  await assertHistory(value);
  const selected = value.runs[0];
  if (value.contracts.at(-1)?.decision.proof) {
    const { decisionFor } = await import("../server/history.ts");
    await decisionFor(selected.results[0].observation.proposal!);
    console.log("Entire transcript, checkpoint, commit and baseline verified.");
  }
  console.log(
    selected.results[0].observation.proposal
      ? "Git patch hashes and Sentry comparison IDs matched."
      : "Legacy v1 export without Git proposal evidence.",
  );
  console.log("Approval chain and verdicts match the supplied observations.");
  console.log("No signature or author identity is asserted.");
  console.log("Run SHA-256", value.runs[0].hash);
  if (selected.results[0].observation.proposal) {
    console.log("Comparison", selected.id, "Contract", selected.contractHash);
    for (const { observation: o } of selected.results) {
      const link = o.trace.correlation!;
      console.log(
        o.variant,
        "trace",
        o.trace.id,
        "transaction",
        link.transactionId,
        "receipt",
        o.first.receipt,
        "→",
        o.retry.receipt ?? "missing",
        "shipments",
        o.shipments.length,
        link.intake
          ? "intake HTTP " + link.intake.join(",")
          : "local transport",
      );
    }
  }
  for (const r of value.runs[0].results)
    console.log(
      r.observation.variant,
      r.verdict,
      r.checks.filter((c) => c.passed).length + "/3",
    );
} catch (error) {
  console.error(
    "Evidence rejected.",
    error instanceof Error ? error.message : "Invalid export.",
  );
  process.exitCode = 1;
}
