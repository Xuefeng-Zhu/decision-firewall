import { readFileSync } from "node:fs";
import type { Decision } from "../shared/model.ts";

// This is an authored example in Entire's checkpoint explain --json format.
// Keep the sample label even when a reviewer selects the file manually.
const sample: unknown = JSON.parse(
  readFileSync(
    new URL("../fixtures/entire.sample.json", import.meta.url),
    "utf8",
  ),
);

type Fields = Record<string, unknown>;
function fields(value: unknown): Fields {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(
      "Choose a single Entire checkpoint JSON object with a summary.",
    );
  }
  return value as Fields;
}

function summaryText(value: unknown, field: string, max: number) {
  if (typeof value !== "string" || !value.trim() || value.length > max) {
    throw new Error(
      "Expected summary." + field + " with 1 to " + max + " characters.",
    );
  }
  // This catches common mistakes, but manual review of the text is still essential.
  const text = value.trim().replace(/[\r\n\t ]+/g, " ");
  if (
    /[\p{Cc}\p{Cf}\p{Cs}<>@]|:\/\/|-----BEGIN |\b(?:bearer\s+|api[_ -]?key\s*[:=]|password\s*[:=]|sk-|gh[pousr]_|github_pat_|xox[baprs]-)/iu.test(
      text,
    )
  ) {
    throw new Error(
      "Remove sensitive text, links, markup and control characters from the summary.",
    );
  }
  return text;
}

function recordedAt(value: unknown) {
  // Go time.Time uses RFC 3339 with optional fractional seconds and timezone.
  const match =
    typeof value === "string" &&
    /^(\d{4})-(\d{2})-(\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(
      value,
    );
  if (
    !match ||
    !Number.isFinite(Date.parse(value)) ||
    Number(match[3]) > new Date(Date.UTC(+match[1], +match[2], 0)).getUTCDate()
  ) {
    throw new Error("Expected a valid Entire session created_at timestamp.");
  }
  return new Date(value).toISOString();
}

/** Read a single-session CLI export or session metadata.json, never the transcript. */
export function importDecision(input: unknown): Decision {
  const data = fields(input);
  if (Buffer.byteLength(JSON.stringify(data)) > 64 * 1024) {
    throw new Error("Choose checkpoint JSON under 64 KiB.");
  }
  const checkpoint = data.checkpoint_id;
  if (
    typeof checkpoint !== "string" ||
    !/^(?:[a-f0-9]{12}|[0-7][0-9A-HJKMNP-TV-Z]{25})$/i.test(checkpoint)
  ) {
    throw new Error(
      "Expected a full Entire checkpoint_id (12 hex digits or a ULID).",
    );
  }

  let session = data;
  if ("sessions" in data || "session_count" in data) {
    if (
      !Array.isArray(data.sessions) ||
      data.sessions.length !== 1 ||
      data.session_count !== 1
    ) {
      throw new Error(
        "Choose one session’s metadata.json or a single-session Entire export.",
      );
    }
    session = fields(data.sessions[0]);
  }
  if (data.partial || data.error || session.error || data.tasks_error) {
    throw new Error("Choose a complete Entire export without read errors.");
  }
  if (!session.summary) {
    throw new Error(
      "Choose an Entire session with a saved intent and outcome summary.",
    );
  }
  const summary = fields(session.summary);
  // Only these plain-text fields enter the contract. Never accept tests,
  // statuses, provenance labels, approval metadata or results from the file.
  return {
    source:
      checkpoint.toLowerCase() === fields(sample).checkpoint_id
        ? "sample"
        : "entire",
    checkpoint,
    title: summaryText(summary.intent, "intent", 200),
    rationale: summaryText(summary.outcome, "outcome", 1600),
    recordedAt: recordedAt(session.created_at),
  };
}

export const sampleDecision: Decision = Object.freeze(importDecision(sample));
