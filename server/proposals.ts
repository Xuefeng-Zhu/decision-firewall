import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Proposal, Variant } from "../shared/model.ts";

const path = "src/orders/confirm.mjs";
const baseline =
  "201520d62a4b820bcbea18f2ee013f29b23b9cb87a98187a9303eb897468e2d3";
const patches = {
  quiet: {
    diff: "f9c29246c49112ea8bd8d0685f892650db553a0e6337100914f857bf4d38a767",
    result: "b2e9eac3a5f4e8f4274df5ec2af759eb8e126ac4967fb8d95ff22f4e3c15fa9a",
  },
  fixed: {
    diff: "19c37e522f2eb7348aee0929caf13f6af8aeb0c55b1e77d7eceef033ccb211e4",
    result: "6b242a5db998d4d63f0b7f3fbc37f8cdcb881a5c6b3ba147f80e44089177e38d",
  },
};

function sha(text: string) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function checked(url: URL | string, pinned: string) {
  const text = readFileSync(url, "utf8");
  if (sha(text) !== pinned)
    throw new Error("Workload differs from the reviewed source.");
  return text;
}

/** Every invocation starts with a fresh index and one exact, local, synthetic blob. */
export function materialize(variant: Variant): Proposal {
  if (variant !== "broken" && variant !== "quiet" && variant !== "fixed")
    throw new Error("Unknown proposal.");
  const before = checked(
    new URL("../workload/" + path, import.meta.url),
    baseline,
  );
  const patch = variant === "broken" ? null : patches[variant];
  const proposed = patch
    ? checked(
        new URL("../workload/patches/" + variant + ".patch", import.meta.url),
        patch.diff,
      )
    : "";
  const cwd = mkdtempSync(join(tmpdir(), "decision-firewall-"));
  const git = (args: string[], input?: string) =>
    execFileSync("git", args, {
      cwd,
      input,
      encoding: "utf8",
      timeout: 5000,
      stdio: ["pipe", "pipe", "pipe"],
      env: {
        PATH: process.env.PATH,
        HOME: cwd,
        LANG: "C",
        GIT_CEILING_DIRECTORIES: tmpdir(),
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_TERMINAL_PROMPT: "0",
      },
    });
  try {
    git(["init", "--quiet", "--template=", "--object-format=sha1"]);
    const baseBlob = git(["hash-object", "-w", "--stdin"], before).trim();
    git([
      "update-index",
      "--add",
      "--cacheinfo",
      "100644," + baseBlob + "," + path,
    ]);
    const tree = git(["write-tree"]).trim();
    git(["checkout-index", "-u", "-a"]);
    if (proposed)
      git(["apply", "--index", "--whitespace=error-all", "-"], proposed);
    const diff = git([
      "diff",
      "--cached",
      "--full-index",
      "--no-color",
      "--no-ext-diff",
      "--no-renames",
      "--no-textconv",
      tree,
      "--",
    ]);
    if (diff !== proposed)
      throw new Error("Staged changes differ from the proposed diff.");
    const after = checked(join(cwd, path), patch?.result ?? baseline);
    const resultBlob = git(["rev-parse", ":" + path]).trim();
    const body = {
      variant,
      path,
      baseBlob,
      resultBlob,
      before,
      after,
      diff,
      baseHash: sha(before),
      resultHash: sha(after),
      diffHash: sha(diff),
    };
    // All values are strings, so sorted keys match the shared canonical digest.
    return Object.freeze({
      ...body,
      hash: sha(JSON.stringify(body, Object.keys(body).sort())),
    });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

let preview: Proposal[] | undefined;
export function listProposals(): Proposal[] {
  preview ??= (["broken", "quiet", "fixed"] as const).map(materialize);
  return preview.slice();
}
