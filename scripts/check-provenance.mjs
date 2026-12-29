/**
 * Read the real Entire checkpoint from an isolated Git object store. No hooks,
 * remotes, existing credentials, checkout or model are needed to verify it.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const root = fileURLToPath(new URL("../", import.meta.url));
const archive = join(root, "docs", "provenance");
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const pinned = {
  bundle: "a697737ab355e22bffce5f54f80192d7bf73c5b84199488cd2595318347a7e45",
  explanation:
    "8c85d4c31bb2ab2637acaffcd322253b9beee0e94fe8db15383bc114b19de9b4",
  commit: "07dfefeb2a87aa7694cf4219b0680bd1de3d2f7e",
  edit: "2f8e07cfd1472b4497265ef06d107ec2fd7f4936",
  checkpoint: "01MB149B67G0C52NTDDV8NA9EX",
  checkpointCommit: "f87872919bef133598935ccae397073692473051",
};

/** Validate the full proof and return the exact reviewed decision projection. */
export function verifyProvenance({ directory = archive, entire } = {}) {
  const source = resolve(directory);
  const read = (name) => readFileSync(join(source, name));
  const bundle = join(source, "shop.bundle");
  assert.equal(
    sha(read("shop.bundle")),
    pinned.bundle,
    "Unexpected provenance bundle",
  );
  const explanation = read("explain.json");
  assert.equal(sha(explanation), pinned.explanation, "Unexpected CLI export");
  const transcript = read("transcript.jsonl");
  const proof = JSON.parse(read("decision.json").toString());
  const scratch = mkdtempSync(join(tmpdir(), "decision-firewall-proof-"));
  const options = {
    cwd: scratch,
    timeout: 10000,
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      PATH: process.env.PATH,
      HOME: scratch,
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_ALLOW_PROTOCOL: "file",
      GIT_TERMINAL_PROMPT: "0",
      ENTIRE_TELEMETRY_OPTOUT: "1",
      ENTIRE_NO_UPDATE_CHECK: "1",
      HTTP_PROXY: "http://127.0.0.1:1",
      HTTPS_PROXY: "http://127.0.0.1:1",
      NO_COLOR: "1",
    },
  };
  const git = (...args) => execFileSync("git", args, options).toString();
  try {
    git("init", "-q", "--template=", "-b", "main");
    git("bundle", "verify", bundle);
    const heads = git("bundle", "unbundle", bundle).trim().split("\n");
    const checkpointRef = "refs/entire/checkpoints/ex/" + pinned.checkpoint;
    assert.deepEqual(
      heads.sort(),
      [
        pinned.edit + " refs/heads/main",
        pinned.checkpointCommit + " " + checkpointRef,
      ].sort(),
      "Unexpected bundle refs",
    );
    git("update-ref", "refs/heads/main", pinned.edit);
    git("update-ref", checkpointRef, pinned.checkpointCommit);
    git("fsck", "--strict", "--no-progress");
    assert.equal(git("rev-parse", "HEAD^").trim(), pinned.commit);
    const trailer = git(
      "log",
      "-1",
      "--format=%(trailers:key=Entire-Checkpoint,valueonly)",
      pinned.commit,
    ).trim();
    assert.equal(trailer, pinned.checkpoint, "Missing checkpoint trailer");
    const blob = (revision, path) =>
      git("cat-file", "blob", revision + ":" + path);
    const fromRef = (path) => blob(pinned.checkpointCommit, path);
    const top = JSON.parse(fromRef("metadata.json"));
    const session = JSON.parse(fromRef("0/metadata.json"));
    const cli = JSON.parse(explanation.toString());
    assert.equal(top.cli_version, "0.14.1");
    assert.equal(top.checkpoint_id, trailer);
    assert.equal(session.checkpoint_id, trailer);
    assert.equal(cli.checkpoint_id, trailer);
    assert.equal(cli.session_count, 1);
    assert.equal(top.sessions[0].transcript, "/0/full.jsonl");
    for (const key of [
      "session_id",
      "created_at",
      "turn_id",
      "agent",
      "model",
      "files_touched",
    ]) {
      assert.deepEqual(
        cli.sessions[0][key],
        session[key],
        "CLI metadata mismatch on " + key,
      );
    }
    const full = fromRef("0/full.jsonl");
    assert.equal(
      sha(full),
      sha(transcript),
      "Transcript differs from the checkpoint",
    );
    assert.equal(fromRef("0/content_hash.txt").trim(), "sha256:" + sha(full));
    const messages = full
      .trim()
      .split("\n")
      .map((row) => JSON.parse(row));
    assert.deepEqual(
      messages.map((m) => m.role),
      ["user", "assistant", "tool"],
    );
    const [request, reply, write] = messages;
    assert.equal(fromRef("0/prompt.txt"), request.content);
    assert.equal(reply.model, session.model);
    assert.equal(write.operation, "create");
    const decisionPath = "decisions/fulfillment.md";
    const editPath = "src/orders/confirm.mjs";
    assert.equal(write.path, decisionPath);
    assert.deepEqual(session.files_touched, [decisionPath]);
    const document = blob(pinned.commit, decisionPath);
    assert.equal(write.sha256, sha(document));
    const [heading, rule, commentary, answer] = document.trim().split("\n\n");
    assert.equal(heading, "# One shipment per order");
    assert.equal(commentary, "## Local model commentary");
    assert.equal(answer, reply.content.trim());
    assert.ok(
      request.content.includes(rule),
      "Decision missing from original prompt",
    );
    assert.equal(
      git("diff", "--name-only", pinned.commit, pinned.edit).trim(),
      editPath,
    );
    assert.equal(
      git("ls-tree", "--name-only", pinned.commit, "--", editPath),
      "",
    );
    const edit = blob(pinned.edit, editPath);
    assert.equal(
      sha(edit),
      sha(readFileSync(join(root, "workload", editPath))),
      "Workload baseline drift",
    );
    assert.deepEqual(
      proof,
      {
        checkpoint: trailer,
        title: heading.slice(2),
        rationale: rule,
        recordedAt: session.created_at,
        commit: pinned.commit,
        checkpointCommit: pinned.checkpointCommit,
        checkpointRef,
        transcriptSha256: sha(full),
        transcriptExcerpt: request.content,
        agent: session.agent,
        model: session.model,
        decisionPath,
        editPath,
        editCommit: pinned.edit,
        editBlobSha256: sha(edit),
        sessionId: session.session_id,
      },
      "Decision projection is inconsistent",
    );
    if (entire) {
      const explain = (format) =>
        execFileSync(
          entire,
          ["checkpoint", "explain", "--commit", pinned.commit, format],
          options,
        );
      assert.deepEqual(
        JSON.parse(explain("--json").toString()),
        cli,
        "CLI readback metadata differs",
      );
      assert.equal(
        sha(explain("--transcript")),
        sha(full),
        "CLI readback transcript differs",
      );
    }
    return proof;
  } finally {
    rmSync(scratch, { force: true, recursive: true });
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const args = process.argv.slice(2);
  if (args.length && (args[0] !== "--entire" || args.length !== 2))
    throw new Error("Expected --entire /path/to/entire");
  const result = verifyProvenance({
    entire: args[1] ? resolve(args[1]) : undefined,
  });
  console.log("Verified Entire checkpoint", result.checkpoint);
  console.log("Decision", result.commit, result.decisionPath);
  console.log("Later handler", result.editCommit, result.editPath);
  console.log("Original transcript SHA-256", result.transcriptSha256);
  if (args[1])
    console.log(
      "Entire CLI re-read matched the captured metadata and full transcript.",
    );
}
