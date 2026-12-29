import assert from "node:assert/strict";
import {
  copyFileSync,
  mkdtempDisposableSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { verifyProvenance } from "../scripts/check-provenance.mjs";

const files = [
  "decision.json",
  "explain.json",
  "shop.bundle",
  "transcript.jsonl",
];
const original = (name: string) =>
  new URL("../docs/provenance/" + name, import.meta.url);

function damaged(name: string, change: (data: Buffer) => Buffer | string) {
  const copy = mkdtempDisposableSync(join(tmpdir(), "df-altered-proof-"));
  try {
    for (const item of files)
      copyFileSync(original(item), join(copy.path, item));
    writeFileSync(join(copy.path, name), change(readFileSync(original(name))));
    verifyProvenance({ directory: copy.path });
  } finally {
    copy.remove();
  }
}

test("Entire proof reads original decision and separately committed baseline", () => {
  const proof = verifyProvenance();
  assert.equal(proof.checkpoint, "01MB149B67G0C52NTDDV8NA9EX");
  assert.equal(proof.decisionPath, "decisions/fulfillment.md");
  assert.equal(proof.editPath, "src/orders/confirm.mjs");
  assert.notEqual(proof.editCommit, proof.commit);
  assert.ok(proof.transcriptExcerpt.includes(proof.rationale));
});

test("a changed checkpoint ref or broken bundle fails before import", () => {
  assert.throws(
    () =>
      damaged("shop.bundle", (data) => {
        const offset = data.indexOf("refs/entire/checkpoints/");
        assert.ok(offset > 0);
        data[offset] = 0x78;
        return data;
      }),
    /Unexpected provenance bundle/,
  );
  assert.throws(
    () => damaged("shop.bundle", (data) => data.subarray(0, 80)),
    /Unexpected provenance bundle/,
  );
});

test("the original transcript and Entire metadata cannot silently drift", () => {
  assert.throws(
    () =>
      damaged("transcript.jsonl", (data) =>
        data.toString().replace("HTTP 200", "HTTP 204"),
      ),
    /Transcript differs/,
  );
  assert.throws(
    () =>
      damaged("explain.json", (data) =>
        data.toString().replace("Order Scribe", "Other Agent"),
      ),
    /Unexpected CLI export/,
  );
});

test("edited display text, fabricated refs and a substituted baseline fail the proof", () => {
  for (const key of [
    "rationale",
    "transcriptExcerpt",
    "checkpointRef",
    "editBlobSha256",
  ]) {
    assert.throws(
      () =>
        damaged("decision.json", (data) => {
          const item = JSON.parse(data.toString());
          item[key] = "substituted";
          return JSON.stringify(item);
        }),
      /Decision projection is inconsistent/,
    );
  }
});
