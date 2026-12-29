import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { History } from "../shared/model.ts";
import { assertHistory, proposalHashes } from "../shared/verify.ts";
import { convexStore } from "../server/convex.ts";
import { decisionFor, readCommentary } from "../server/history.ts";
import { listProposals } from "../server/proposals.ts";
import { flash } from "../server/flash.ts";
import { study } from "../server/study.ts";
import { repairCases } from "../server/repair.ts";
import { verifyFlash } from "../study/flash/verify.mjs";
import { studyRequest } from "../hosted/study.ts";
import { referenceRun } from "../hosted/reference.ts";

// Use an empty disposable local Convex instance. Never export the developer's
// current ledger. The only permitted input is the pinned, synthetic film run.
const source: History = JSON.parse(
  readFileSync("docs/v4/film/evidence.json", "utf8"),
);
await assertHistory(source);
assert.equal(source.contracts.length, 1);
assert.equal(source.runs.length, 1);
assert.equal(source.runs[0].hash, referenceRun);
const proposals = listProposals();
const decision = await decisionFor(proposals[0]);
assert.deepEqual(decision, source.contracts[0].decision);
const db = convexStore(process.env.DF_CONVEX_TEST_URL!);
assert.deepEqual(await db.history(), { contracts: [], runs: [] });
await db.approve(source.contracts[0]);
await db.record(source.runs[0]);
const reference = await db.history();
await assertHistory(reference);
assert.deepEqual(reference, source);

await verifyFlash();
const data = {
  flash: flash(),
  study: study(),
  cases: repairCases(),
  matrix: JSON.parse(readFileSync("docs/v3/repair-matrix.json", "utf8")),
};
await studyRequest(data, "flash", {});
await studyRequest(data, "study");
const dir = "hosted/generated/";
mkdirSync(dir, { recursive: true });
for (const p of proposals) {
  assert.equal(p.hash, proposalHashes[p.variant]);
  assert.deepEqual(
    p,
    reference.runs[0].results.find((r) => r.observation.variant === p.variant)
      ?.observation.proposal,
  );
  writeFileSync(dir + p.variant + ".mjs", p.after);
}
writeFileSync(
  dir + "review.json",
  JSON.stringify({ reference, commentary: readCommentary(decision) }),
);
writeFileSync(dir + "study.json", JSON.stringify(data));
console.log(
  "Convex accepted the approved contract and independently validated the film replay. Read-back matched. All proposals and studies verified.",
);
