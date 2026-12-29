import { strict as assert } from "node:assert";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { verifyExample, revisions } from "../src/firewall/recording.ts";
import type { History } from "../shared/model.ts";

const load = (): History =>
  JSON.parse(readFileSync("docs/v4/film/evidence.json", "utf8"));
test("the order example recomputes both verdicts and binds the handler snapshots", async () => {
  const { contract, original, quiet, fixed } = await verifyExample(load());
  assert.equal(contract.reviewer, "Demo reviewer");
  assert.equal(
    contract.decision.checkpoint,
    JSON.parse(readFileSync("docs/provenance/decision.json", "utf8"))
      .checkpoint,
  );
  assert.equal(
    original.observation.trace.errors[0].type,
    "DuplicateOrderError",
  );
  assert.equal(quiet.verdict, "failed");
  assert.equal(fixed.verdict, "verified");
  for (const [r, revision] of [
    [quiet, revisions.quiet],
    [fixed, revisions.fixed],
  ] as const) {
    assert.equal(
      createHash("sha256").update(r.observation.proposal!.after).digest("hex"),
      revision.digest,
    );
    assert.equal(r.observation.retry.status, 200);
    assert.equal(r.observation.trace.errors.length, 0);
  }
  assert.deepEqual(
    quiet.checks.map((c) => c.passed),
    [true, false, false],
  );
  assert.deepEqual(
    fixed.checks.map((c) => c.passed),
    [true, true, true],
  );
});
test("a modified shipment, decision or substituted run cannot show a verdict", async () => {
  const changed = load();
  changed.runs[0].results[1].observation.shipments.pop();
  await assert.rejects(verifyExample(changed));
  const other = load();
  other.contracts[0].reviewer = "Another reviewer";
  await assert.rejects(verifyExample(other));
  const duplicate = load();
  duplicate.runs.push(duplicate.runs[0]);
  await assert.rejects(verifyExample(duplicate));
});
