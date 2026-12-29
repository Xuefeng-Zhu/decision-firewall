import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import type { History } from "../shared/model.ts";
import { assertHistory } from "../shared/verify.ts";
import { digest } from "../shared/hash.ts";
import { deliveryApproval, receipt } from "../server/replay.ts";
function get(path = "docs/v2/evidence.json"): History {
  return JSON.parse(readFileSync(path, "utf8"));
}
test("delivery requires the actual current approval with verified provenance", async () => {
  const current = get(),
    older = get("docs/evidence.json");
  await assert.rejects(deliveryApproval(current, undefined), /approval/);
  await assert.rejects(
    deliveryApproval(current, older.contracts[0].hash),
    /approval/,
  );
  await assert.rejects(
    deliveryApproval(older, older.contracts[0].hash),
    /approval/,
  );
  assert.equal(
    await deliveryApproval(current, current.contracts[0].hash),
    current.contracts[0],
  );
});
test("local receipt binds observations to event, contract, ledger and verifier without suggesting a hosted upload", () => {
  const history = get();
  const r = receipt(history.runs[0]);
  assert.equal(r.contract, history.contracts[0].hash);
  assert.equal(r.results[0].errorIds.length, 1);
  assert.deepEqual(
    r.results.map((o) => [o.retry, o.shipments, o.passed, o.verdict, o.intake]),
    [
      [null, 1, 1, "failed", null],
      ["RCPT-1042-2", 2, 1, "failed", null],
      ["RCPT-1042", 1, 3, "verified", null],
    ],
  );
});
test("rehashed evidence cannot mix local and development delivery or omit a response", async () => {
  const h = get();
  const run = h.runs[0];
  const update = async () => {
    const { hash, ...rest } = run;
    run.hash = await digest(rest);
    return assertHistory(h);
  };
  run.results[0].observation.trace.correlation!.intake = [200, 200];
  await assert.rejects(update(), /intake/);
  run.results[1].observation.trace.correlation!.intake = [200];
  run.results[2].observation.trace.correlation!.intake = [429];
  await assert.rejects(update(), /intake/);
  run.results[2].observation.trace.correlation!.intake = [200];
  await update();
  run.results[0].observation.trace.correlation!.intake = [200];
  await assert.rejects(update(), /intake/);
});
