import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { repairCases, runRepair } from "../server/repair.ts";
const cases = repairCases();
const results = [];
for (const item of cases) {
  const attempts = [];
  for (let a = 0; a < item.modules[0].options.length; a++) {
    for (let b = 0; b < item.modules[1].options.length; b++) {
      const picks = [a, b];
      const result = await runRepair(item.id, picks);
      assert(result);
      const { diff, hash, checks, passed } = result;
      attempts.push({ picks, hash, passed, checks, diff });
    }
  }
  assert.equal(attempts.length, 9);
  assert.equal(new Set(attempts.map((r) => r.hash)).size, 9);
  const accepted = attempts.filter((a) => a.passed);
  assert.equal(accepted.length, 1);
  console.log(
    item.title,
    "·",
    item.checkpoint,
    "· 1/9 passed · accepted indexes",
    accepted[0].picks,
  );
  results.push({
    task: item.id,
    checkpoint: item.checkpoint,
    editCommit: item.editCommit,
    attempts,
  });
}
const path = "docs/v3/repair-matrix.json";
const text =
  JSON.stringify(
    { kind: "exhaustive, deterministic, no model", results },
    null,
    2,
  ) + "\n";
if (process.argv[2] === "--snapshot") writeFileSync(path, text, { flag: "wx" });
assert.equal(readFileSync(path, "utf8"), text);
console.log(
  "Verified 27 Git diffs, 108 business check outcomes and 3 passing combinations.",
);
