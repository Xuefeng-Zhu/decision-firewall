import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { verifyProvenance } from "../scripts/check-provenance.mjs";
import { digest } from "../shared/hash.ts";
import { decisionPin } from "../shared/verify.ts";
import type { Decision, Proposal } from "../shared/model.ts";

/** Retrieve the prior decision by exact edit location and source, never fuzzy text. */
export async function decisionFor(
  edit: Pick<Proposal, "path" | "baseHash">,
): Promise<Decision> {
  const { checkpoint, title, rationale, recordedAt, ...proof } =
    verifyProvenance();
  const decision: Decision = {
    source: "entire",
    checkpoint,
    title,
    rationale,
    recordedAt,
    proof,
  };
  if (
    proof.editPath !== edit.path ||
    proof.editBlobSha256 !== edit.baseHash ||
    (await digest(decision)) !== decisionPin
  )
    throw new Error("Entire evidence does not match this edit.");
  return decision;
}

/** Display the model response separately. It never enters the approved policy. */
export function readCommentary(decision: Decision) {
  const text = readFileSync(
    new URL("../docs/provenance/transcript.jsonl", import.meta.url),
    "utf8",
  );
  if (
    !decision.proof ||
    createHash("sha256").update(text).digest("hex") !==
      decision.proof.transcriptSha256
  )
    throw new Error("Transcript differs from the verified decision.");
  const lines = text.trim().split("\n");
  return String(
    lines.map((line) => JSON.parse(line)).find((x) => x.role === "assistant")
      .content,
  );
}
