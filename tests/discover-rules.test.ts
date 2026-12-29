import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { discoverRules, type HistorySource } from "../shared/discover-rules.ts";

const sha = "a".repeat(40);
const source = (text: string, path = "docs/adr/orders.md"): HistorySource => ({
  text,
  path,
  sha,
});
const document = (path: string) => source(readFileSync(path, "utf8"), path);
const decision = document("docs/provenance/decision.json");
const transcript = document("docs/provenance/transcript.jsonl");

test("a real recorded rationale yields exactly its three checks and pins the containing revision", () => {
  const entry = JSON.parse(decision.text);
  const results = discoverRules([transcript, decision]);
  assert.deepEqual(results, discoverRules([decision, transcript]));
  assert.equal(results.length, 1);
  const [item] = results;
  assert.equal(item.title, "One shipment per order");
  assert.equal(item.path, decision.path);
  assert.equal(item.sha, sha);
  assert.notEqual(item.sha, entry.commit);
  assert.equal(item.checkpoint, entry.checkpoint);
  assert.equal(item.quote, entry.rationale);
  assert.equal(item.line, 4);
  assert(decision.text.split("\n")[item.line - 1].includes(item.quote));
  assert.deepEqual(item.rules, [
    { path: "retry.status", op: "eq", value: "200" },
    { path: "retry.receipt", op: "same", value: "first.receipt" },
    { path: "shipments", op: "count", value: "1" },
  ]);
  assert.equal("approved" in item, false);
  assert.equal(discoverRules([source("cost <= 50"), decision])[1].id, item.id);
});

test("only user transcript lines contribute. Source fields cannot approve or replace checks", () => {
  const ignored = JSON.stringify({
    role: "assistant",
    content: "retry.status == 500",
  });
  const row = JSON.stringify({
    role: "user",
    content: "An order retry must reuse the same receipt.",
  });
  const [item] = discoverRules([
    source([ignored, "malformed", row].join("\n"), "full.jsonl"),
  ]);
  assert.equal(item.line, 3);
  assert.deepEqual(item.rules, [
    { path: "retry.receipt", op: "same", value: "first.receipt" },
  ]);
  const data = {
    rationale: "Return exactly one shipment per order.",
    rules: [{ path: "credits", op: "eq", value: "0" }],
    approved: true,
    sha: "forged",
  };
  const [draft] = discoverRules([
    source(JSON.stringify(data), "decision.json"),
  ]);
  assert.equal(draft.sha, sha);
  assert.deepEqual(draft.rules, [
    { path: "shipments", op: "count", value: "1" },
  ]);
  assert.equal("approved" in draft, false);
  assert.deepEqual(
    discoverRules([
      source(
        '{"rationale":"x", "rationale":"One shipment per order"}',
        "decision.json",
      ),
    ]),
    [],
  );
});

test("Markdown and commit statements retain their exact evidence, line and strict comparisons", () => {
  const quote = "- `ack.latencyMs` must not exceed 300.";
  const docs = source(
    [
      "# Rejected alternatives",
      "ack.latencyMs == 301",
      "## Decision",
      quote,
      "> ack.latencyMs == 0",
      "~~~",
      "ack.latencyMs == 2",
      "~~~",
      "<!--",
      "ack.latencyMs == 8",
      "-->",
      "credits.held must be 30.",
      "holds must have exactly 1 item.",
      "retry.id must match first.id.",
    ].join("\r\n"),
  );
  const results = discoverRules([
    docs,
    source(
      "Require stable retry IDs\n\nInvariant: accepted >= 3",
      "COMMIT_EDITMSG",
    ),
    docs,
  ]);
  assert.equal(results[0].quote, quote);
  assert.equal(results[0].line, 4);
  assert.equal(results.at(-1)!.line, 3);
  assert.deepEqual(
    results.map((c) => c.rules[0]),
    [
      { path: "ack.latencyMs", op: "lte", value: "300" },
      { path: "credits.held", op: "eq", value: "30" },
      { path: "holds", op: "count", value: "1" },
      { path: "retry.id", op: "same", value: "first.id" },
      { path: "accepted", op: "gte", value: "3" },
    ],
  );
  assert(results.every((c) => !c.conflict));
});

test("existing reservation policy does not imply HTTP 200 or an amount", () => {
  const [item] = discoverRules([document("fixtures/review-policy.json")]);
  assert.deepEqual(item.rules, [
    {
      path: "retry.reservationId",
      op: "same",
      value: "original.reservationId",
    },
    { path: "holds", op: "count", value: "1" },
  ]);
});

test("unsupported or ambiguous conditions are left to a reviewer", () => {
  const results = discoverRules([
    source(
      [
        "refund <= paid",
        "A refund must never exceed the customer's original payment.",
        "Order retries must not return HTTP 200.",
        "An order retry must return HTTP 200 or 201.",
        "The order must ship once unless the customer opts out.",
        "Should we allow a second shipment?",
        "A proposed change would require exactly one shipment.",
        "Contributors must install Node.",
      ].join("\n"),
    ),
  ]);
  assert.deepEqual(
    results.map((c) => c.line),
    [1, 2, 3, 4, 5],
  );
  assert(results.every((c) => c.rules.length === 0));
});

test("incompatible explicit checks flag both sources and remain separate candidates", () => {
  const results = discoverRules([
    decision,
    source(
      "retry.status must be 204\nprice <= 5\nprice >= 6\nother >= 6\nother <= 7",
    ),
  ]);
  assert.deepEqual(
    results.map((c) => !!c.conflict),
    [true, true, true, true, false, false],
  );
});

test("unpinned, malformed and oversized documents cannot create a rule", () => {
  assert.deepEqual(
    discoverRules([
      { ...decision, sha: "HEAD" },
      source("Must ship exactly once", "broken.json"),
      source("  ".repeat(300000) + "\nOrder retry must return HTTP 200"),
      source(
        "constructor == 123\nbad..path >= 4\namount must equal 9007199254740993",
      ),
    ]),
    [],
  );
});

test("line-wrapped requirements retain exact source text and do not consume independent checks", () => {
  const quote =
    "Order retries must return HTTP\r\n200 and preserve the same receipt.\r\nKeep exactly one shipment.";
  const [candidate, other] = discoverRules([
    source("# Decision\r\n" + quote + '\r\nlabel == "a  b*".'),
  ]);
  assert.equal(candidate.line, 2);
  assert.equal(candidate.quote, quote);
  assert.deepEqual(candidate.rules, discoverRules([decision])[0].rules);
  assert.equal(other.line, 5);
  assert.equal(other.rules[0].value, '"a  b*"');
});

test("withdrawn ADRs are excluded before considering their statements", () => {
  for (const status of [
    "**Status:** Superseded by ADR 5",
    "## Status\n\nRejected",
    "Status: Draft",
  ]) {
    assert.deepEqual(
      discoverRules([
        source(
          "# Retry\n" + status + "\n## Decision\nKeep exactly one shipment.",
        ),
      ]),
      [],
    );
  }
});
