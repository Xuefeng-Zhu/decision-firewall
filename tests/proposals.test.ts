import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  appendFileSync,
  cpSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { sampleDecision } from "../server/entire.ts";
import { listProposals, materialize } from "../server/proposals.ts";
import { observe } from "../server/service.ts";
import { digest, intact } from "../shared/hash.ts";
import type { Variant } from "../shared/model.ts";
import {
  assertRun,
  makeContract,
  makeRun,
  proposalHashes,
  variants,
} from "../shared/verify.ts";

const sha = (value: string) => createHash("sha256").update(value).digest("hex");
const blob = (text: string) =>
  createHash("sha1")
    .update("blob " + Buffer.byteLength(text) + "\0" + text)
    .digest("hex");

test("the previews bind the historical baseline, Git blob IDs, staged diff and exact reviewed result", async () => {
  const decision = JSON.parse(
    readFileSync(
      new URL("../docs/provenance/decision.json", import.meta.url),
      "utf8",
    ),
  );
  const proposals = listProposals();
  assert.deepEqual(
    proposals.map((p) => p.variant),
    variants,
  );
  for (const p of proposals) {
    assert.equal(p.path, decision.editPath);
    assert.equal(p.baseHash, decision.editBlobSha256);
    assert.equal(p.baseBlob, blob(p.before));
    assert.equal(p.resultBlob, blob(p.after));
    assert.equal(p.baseHash, sha(p.before));
    assert.equal(p.diffHash, sha(p.diff));
    assert.equal(p.resultHash, sha(p.after));
    assert.equal(p.hash, proposalHashes[p.variant]);
    assert.ok(await intact(p));
    assert.equal(p.diff.length === 0, p.variant === "broken");
    if (p.variant !== "broken") {
      assert.ok(
        p.diff.includes(
          "index " + p.baseBlob + ".." + p.resultBlob + " 100644",
        ),
      );
      assert.ok(p.diff.includes("--- a/" + p.path + "\n+++ b/" + p.path));
    }
  }
  proposals.reverse();
  assert.equal(listProposals()[0].variant, "broken");
  assert.throws(
    () => materialize("unsupported" as Variant),
    /Unknown proposal/,
  );
});

test("each checkout ignores ambient Git paths and leaves no disposable checkout behind", () => {
  const scratch = mkdtempSync(join(tmpdir(), "proposal-check-"));
  const before = process.env;
  try {
    process.env = {
      ...before,
      TMPDIR: scratch,
      GIT_DIR: join(scratch, "other-repo"),
      GIT_INDEX_FILE: join(scratch, "outside"),
      GIT_WORK_TREE: scratch,
    };
    const quiet = materialize("quiet");
    const correct = materialize("fixed");
    const again = materialize("quiet");
    assert.notEqual(quiet.resultHash, correct.resultHash);
    assert.deepEqual(quiet, again);
    assert.deepEqual(readdirSync(scratch), []);
  } finally {
    process.env = before;
    rmSync(scratch, { recursive: true, force: true });
  }
});

test("an edited built-in patch or baseline is rejected before dispatch", async () => {
  const scratch = mkdtempSync(join(tmpdir(), "proposal-fixture-"));
  try {
    const entry = join(scratch, "server", "proposals.ts");
    cpSync(new URL("../server/proposals.ts", import.meta.url), entry);
    cpSync(
      new URL("../workload/", import.meta.url),
      join(scratch, "workload"),
      { recursive: true },
    );
    const fixture = await import(pathToFileURL(entry).href);
    assert.equal(fixture.materialize("fixed").hash, proposalHashes.fixed);
    appendFileSync(join(scratch, "workload/patches/fixed.patch"), "\n");
    assert.throws(
      () => fixture.materialize("fixed"),
      /differs from the reviewed source/,
    );
    appendFileSync(join(scratch, "workload/src/orders/confirm.mjs"), "\n");
    assert.throws(
      () => fixture.materialize("broken"),
      /differs from the reviewed source/,
    );
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});

test("actual dispatch uses the previewed source and Sentry carries that binding into evidence", async () => {
  const comparison = crypto.randomUUID();
  const observations = await Promise.all(
    variants.map((v) => observe(v, comparison)),
  );
  assert.deepEqual(
    observations.map((o) => o.proposal),
    listProposals(),
  );
  for (const o of observations) {
    assert.equal(o.trace.correlation?.comparisonId, comparison);
    assert.equal(o.trace.correlation?.proposalHash, o.proposal!.hash);
  }
  const contract = await makeContract(sampleDecision, "QA", "", null);
  const run = await makeRun(observations, contract);
  assert.equal(run.id, comparison);
  assert.deepEqual(
    run.results.map((r) => r.verdict),
    ["failed", "failed", "verified"],
  );
  const changed = structuredClone(run);
  const o = changed.results[1].observation;
  const proposal = o.proposal!;
  proposal.diff += "\n";
  proposal.diffHash = sha(proposal.diff);
  const { hash: oldPatch, ...candidate } = proposal;
  proposal.hash = await digest(candidate);
  o.trace.correlation!.proposalHash = proposal.hash;
  const { hash: oldRun, ...data } = changed;
  changed.hash = await digest(data);
  await assert.rejects(assertRun(changed, contract), /proposal/i);
});
