import { createHash } from "node:crypto";
import { appendFileSync, lstatSync, readFileSync } from "node:fs";
import { assess, parseEvidence, validatePolicy } from "../shared/assessment.ts";

// Execution permission only. These are the three reviewed JavaScript blobs
// pinned in server/proposals.ts. They do not determine the business verdict.
const reviewed = new Set([
  "201520d62a4b820bcbea18f2ee013f29b23b9cb87a98187a9303eb897468e2d3",
  "b2e9eac3a5f4e8f4274df5ec2af759eb8e126ac4967fb8d95ff22f4e3c15fa9a",
  "6b242a5db998d4d63f0b7f3fbc37f8cdcb881a5c6b3ba147f80e44089177e38d",
]);

class DuplicateOrderError extends Error {}

function sha256(input) {
  return createHash("sha256").update(input).digest("hex");
}

// An unsupported change must never count as a passed or failed business check.
export async function evaluateOrder(source, policy) {
  const approved = validatePolicy(policy);
  const evidence = await observeOrder(source);
  return evidence.observation
    ? { ...evidence, assessment: assess(approved, evidence.observation) }
    : evidence;
}

// A pending review can collect facts, but cannot certify a repair.
async function observeOrder(source) {
  if (typeof source !== "string")
    throw new Error("Expected JavaScript source text.");
  // Snapshot once. Neither a path nor a branch name is ever imported.
  const bytes = Buffer.from(source);
  if (!reviewed.has(sha256(bytes))) {
    return {
      assessment: { verdict: "incomplete", results: [] },
      observation: null,
      reason:
        "This order handler has not been reviewed for execution. No code ran.",
    };
  }
  const { confirm } = await import(
    "data:text/javascript;base64," + bytes.toString("base64")
  );
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`CREATE TABLE shipments (
      id INTEGER PRIMARY KEY, order_id TEXT NOT NULL, token TEXT NOT NULL, receipt TEXT NOT NULL
    ) STRICT`);
    async function attempt() {
      const request = new Request(
        "https://orders.invalid/orders/ORD-1042/confirm",
        {
          method: "POST",
          headers: { "Idempotency-Key": "confirm-1042" },
        },
      );
      try {
        const response = confirm(db, request, {
          step: (_name, run) => run(),
          DuplicateOrderError,
        });
        const { receipt } = await response.json();
        return { status: response.status, receipt };
      } catch (error) {
        if (!(error instanceof DuplicateOrderError)) throw error;
        return { status: 500, receipt: null };
      }
    }
    // The client loses the first response. Its retry uses precisely the same key.
    const first = await attempt();
    const retry = await attempt();
    // Read the committed state independently of either response.
    const shipments = db
      .prepare(
        "SELECT id, order_id AS orderId, receipt FROM shipments ORDER BY id",
      )
      .all()
      .map((row) => ({ ...row }));
    const observation = {
      first,
      retry,
      shipments,
      shipmentCount: shipments.length,
    };
    return { observation };
  } finally {
    db.close();
  }
}

function load(path, limit) {
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.size > limit)
    throw new Error("Expected a small regular file.");
  // Preserve an initial BOM. Only the reviewed source bytes may execute.
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
    readFileSync(path),
  );
}

// Literal data stays inside a table cell, including any Markdown punctuation.
function literal(value) {
  return String(value)
    .replace(/[&<>|`\[\]\\*_~!#@]/gu, (ch) => "&#" + ch.codePointAt(0) + ";")
    .replace(/\s+/gu, " ");
}

function summary(report) {
  const { verdict, results } = report.assessment;
  const json = report.evidenceType === "json";
  const lines = [
    "## Decision Firewall · " + verdict,
    "",
    json
      ? "JSON configuration check. Values come directly from the PR file. No service behavior was tested."
      : "Order handler check. Replay a lost response, retry with the same key and inspect committed shipments in SQLite.",
    "",
  ];
  if (/^[a-f0-9]{40}$/.test(process.env.DF_HEAD_SHA ?? "")) {
    lines.push("PR head `" + process.env.DF_HEAD_SHA + "`", "");
  }
  if (report.reason) lines.push(literal(report.reason), "");
  if (!results.length && report.observation) {
    const { first, retry, shipmentCount } = report.observation;
    lines.push(
      "Observed synthetic retry in SQLite",
      "",
      "- First receipt \`" + first.receipt + "\`",
      "- Retry HTTP " + retry.status + " · receipt \`" + retry.receipt + "\`",
      "- Shipments recorded " + shipmentCount,
      "",
    );
  }
  if (results.length) {
    lines.push(
      "| Check | Expected | Actual | Result |",
      "| --- | --- | --- | --- |",
    );
    for (const { rule, expected, actual, status } of results) {
      lines.push(
        "| " +
          [rule.path + " (" + rule.op + ")", expected, actual, status]
            .map(literal)
            .join(" | ") +
          " |",
      );
    }
    lines.push("");
  }
  if (report.sourceSha256) {
    lines.push(
      (json ? "JSON" : "Handler") + " SHA-256 `" + report.sourceSha256 + "`",
      "",
      "Policy SHA-256 `" + report.policySha256 + "`",
      "",
    );
  }
  return lines.join("\n") + "\n";
}

async function run(args) {
  const json = args[2] === "json";
  try {
    if (args.length !== 2 && !(json && args.length === 3)) {
      return {
        assessment: { verdict: "incomplete", results: [] },
        observation: null,
        reason: "Usage: node firewall/run.mjs POLICY_FILE SOURCE_FILE [json]",
      };
    }
    if (args[0] === "--observe-order" && args.length === 2) {
      const source = load(args[1], 64 * 1024);
      const evidence = await observeOrder(source);
      return {
        ...evidence,
        assessment: { verdict: "incomplete", results: [] },
        reason:
          evidence.reason ??
          "Awaiting review. No business rule has been approved or evaluated.",
      };
    }
    const policy = load(args[0], 512 * 1024);
    const approved = validatePolicy(parseEvidence(policy));
    const source = load(args[1], (json ? 512 : 64) * 1024);
    const hashes = {
      policySha256: sha256(policy),
      sourceSha256: sha256(source),
    };
    if (json) {
      // No code execution. Do not copy the entire pull request file into logs.
      return {
        ...hashes,
        evidenceType: "json",
        assessment: assess(approved, parseEvidence(source)),
      };
    }
    return { ...hashes, ...(await evaluateOrder(source, approved)) };
  } catch {
    return {
      assessment: { verdict: "incomplete", results: [] },
      observation: null,
      evidenceType: json ? "json" : "order",
      reason: json
        ? "Unable to verify the JSON file. Check for malformed input, duplicate keys, or an invalid policy."
        : "Unable to verify the order. Check the approved policy and handler files, then rerun with Node 24.",
    };
  }
}

if (import.meta.main) {
  const report = await run(process.argv.slice(2));
  // Keep arbitrary JSON strings literal in workflow logs.
  console.log(JSON.stringify(report).replaceAll("##[", "\\u0023\\u0023["));
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary(report));
  }
  process.exitCode = { passed: 0, failed: 1, incomplete: 2 }[
    report.assessment.verdict
  ];
}
