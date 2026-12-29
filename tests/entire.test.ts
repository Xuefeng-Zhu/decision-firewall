import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { importDecision, sampleDecision } from "../server/entire.ts";

// Synthetic shape matching Entire's checkpointExportJSON and checkpoint.Metadata.
const session = {
  index: 0,
  created_at: "2026-12-28T10:45:01.123456789-08:00",
  summary: {
    intent: "Confirm an order once",
    outcome: "Return the original receipt.\n Do not repeat fulfillment.",
  },
};
const exported = {
  checkpoint_id: "01KD7BBCS50EHAM0NR0GE8KYQV",
  checkpoints_count: 1,
  session_count: 1,
  sessions: [session],
};

test("sample stays labeled when reimported", () => {
  const fixture = JSON.parse(
    readFileSync(
      new URL("../fixtures/entire.sample.json", import.meta.url),
      "utf8",
    ),
  );
  assert.equal(sampleDecision.source, "sample");
  assert.equal(sampleDecision.checkpoint, "d3c1510f0001");
  assert.deepEqual(importDecision(fixture), sampleDecision);
});

test("CLI export projects summary and timestamp only, dropping untrusted policy and evidence", () => {
  assert.deepEqual(
    importDecision({
      ...exported,
      source: "sample",
      reviewer: "Somebody",
      expectations: { shipments: 2 },
      results: ["passed"],
      sessions: [
        { ...session, files_touched: ["sample.ts"], session_id: "ignored" },
      ],
    }),
    {
      source: "entire",
      checkpoint: exported.checkpoint_id,
      recordedAt: "2026-12-28T18:45:01.123Z",
      title: "Confirm an order once",
      rationale: "Return the original receipt. Do not repeat fulfillment.",
    },
  );
});

test("single session metadata accepts legacy checkpoint IDs", () => {
  const fields = {
    ...session,
    checkpoint_id: "f00dcafe0002",
    session_id: "synthetic",
  };
  assert.deepEqual(importDecision(fields), {
    ...importDecision(exported),
    checkpoint: fields.checkpoint_id,
  });
});

test("reject missing, ambiguous and partially read sessions", () => {
  for (const invalid of [
    null,
    [exported],
    {},
    { ...exported, sessions: [session, session] },
    { ...exported, session_count: 2 },
    { ...exported, sessions: [] },
    { ...exported, sessions: [{ ...session, error: "failed" }] },
    { ...exported, partial: true },
    { ...exported, sessions: [{ ...session, summary: undefined }] },
    {
      ...exported,
      sessions: [{ ...session, summary: { intent: "no outcome" } }],
    },
  ])
    assert.throws(() => importDecision(invalid));
});

test("reject malformed checkpoint IDs and impossible session dates", () => {
  for (const checkpoint_id of ["short", "zzzzzzzzzzzz", "8".repeat(26)]) {
    assert.throws(
      () => importDecision({ ...exported, checkpoint_id }),
      /checkpoint_id/,
    );
  }
  for (const created_at of [
    "2026-12-28",
    "2026-02-29T10:00:00Z",
    "2026-12-28T24:00:00Z",
    12345,
  ]) {
    assert.throws(
      () =>
        importDecision({ ...exported, sessions: [{ ...session, created_at }] }),
      /created_at/,
    );
  }
});

test("reject excessive size, markup, hidden controls and common sensitive text patterns", () => {
  assert.throws(
    () => importDecision({ ...exported, extra: "x".repeat(65536) }),
    /64 KiB/,
  );
  for (const outcome of [
    " ",
    "x".repeat(1601),
    "<b>Unsafe</b>",
    "email@",
    "a\u202eb",
    "api_key=",
  ]) {
    const summary = { ...session.summary, outcome };
    assert.throws(() =>
      importDecision({ ...exported, sessions: [{ ...session, summary }] }),
    );
  }
});
