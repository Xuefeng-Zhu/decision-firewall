import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempDisposableSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { tasks, type TaskId } from "./tasks.ts";

const base = fileURLToPath(new URL("./", import.meta.url));
const checksum = (content: string | Buffer) =>
  createHash("sha256").update(content).digest("hex");

// Pinned full histories. Only the original three synthetic bundles may be opened.
const pins = {
  ride: "0a9603d93b36c4b052a4d526496deea22e8c98e0ba9cce7e124b4c06f48997bf",
  posters: "ed0a4a7f54fe61aad1ba0030fb17758f6c3af7ccdda8e896bf92f52b5c0b9f22",
  league: "66632abae897245b2740d4454121a9fa9bc375ccdb00d70f9de7b16e8ed72141",
};

export function workspace(prefix: string) {
  const temp = mkdtempDisposableSync(join(tmpdir(), prefix));
  const options = {
    cwd: temp.path,
    timeout: 10000,
    stdio: ["pipe", "pipe", "pipe"] as ["pipe", "pipe", "pipe"],
    env: {
      PATH: process.env.PATH,
      HOME: temp.path,
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_ALLOW_PROTOCOL: "file",
      GIT_TERMINAL_PROMPT: "0",
      ENTIRE_TELEMETRY_OPTOUT: "1",
      ENTIRE_NO_UPDATE_CHECK: "1",
      HTTPS_PROXY: "http://127.0.0.1:1",
      HTTP_PROXY: "http://127.0.0.1:1",
      NO_COLOR: "1",
    },
  };
  const git = (...args: string[]) =>
    execFileSync("git", args, options).toString();
  try {
    git("init", "-q", "--template=", "-b", "main");
    return { temp, options, git };
  } catch (error) {
    temp.remove();
    throw error;
  }
}

export function readHistory(id: TaskId, entire?: string) {
  assert.ok(Object.hasOwn(pins, id));
  const dir = join(base, "history", id);
  const read = (name: string) => readFileSync(join(dir, name), "utf8");
  const bundle = join(dir, "history.bundle");
  const proof = JSON.parse(read("proof.json"));
  assert.equal(checksum(readFileSync(bundle)), pins[id]);
  assert.equal(proof.bundleSha256, pins[id]);
  const { temp, git, options } = workspace("df-history-");
  try {
    git("bundle", "verify", bundle);
    const heads = git("bundle", "unbundle", bundle).trim().split("\n");
    assert.match(
      proof.ref,
      /^refs\/entire\/checkpoints\/[a-z0-9]{2}\/[A-Z0-9]{26}$/,
    );
    assert.deepEqual(
      heads.sort(),
      [
        proof.editCommit + " refs/heads/main",
        proof.checkpointCommit + " " + proof.ref,
      ].sort(),
    );
    git("update-ref", "refs/heads/main", proof.editCommit);
    git("update-ref", proof.ref, proof.checkpointCommit);
    git("fsck", "--strict", "--no-progress");
    assert.equal(git("rev-parse", "HEAD^").trim(), proof.commit);
    const checkpoint = git(
      "log",
      "-1",
      "--format=%(trailers:key=Entire-Checkpoint,valueonly)",
      "HEAD^",
    ).trim();
    assert.equal(checkpoint, proof.checkpoint);
    assert.ok(proof.ref.endsWith("/" + checkpoint));
    const blob = (rev: string, path: string) =>
      git("cat-file", "blob", rev + ":" + path);
    const transcript = blob(proof.ref, "0/full.jsonl");
    assert.equal(transcript, read("transcript.jsonl"));
    assert.equal(checksum(transcript), proof.transcriptSha256);
    assert.equal(
      blob(proof.ref, "0/content_hash.txt").trim(),
      "sha256:" + checksum(transcript),
    );
    const rows = transcript
      .trim()
      .split("\n")
      .map((row) => JSON.parse(row));
    assert.deepEqual(
      rows.map((r) => r.role),
      ["user", "tool"],
    );
    const record = rows[1];
    assert.equal(record.operation, "create");
    assert.equal(record.path, "decisions/business-rule.md");
    const original = blob("HEAD^", record.path);
    assert.equal(checksum(original), record.sha256);
    assert.equal(
      original,
      readFileSync(join(base, "policies", id + ".md"), "utf8"),
    );
    const decision = original.trim();
    assert.equal(decision, rows[0].content);
    assert.equal(decision, blob(proof.ref, "0/prompt.txt").trim());
    const exported = JSON.parse(read("entire.json"));
    const metadata = JSON.parse(blob(proof.ref, "0/metadata.json"));
    assert.equal(metadata.checkpoint_id, checkpoint);
    assert.equal(metadata.agent, "Policy Clerk");
    assert.equal(metadata.model ?? "", "");
    assert.equal(metadata.cli_version, "0.14.1");
    assert.deepEqual(metadata.files_touched, [record.path]);
    assert.equal(exported.checkpoint_id, checkpoint);
    assert.equal(exported.session_count, 1);
    assert.equal(exported.sessions[0].model, undefined);
    for (const key of [
      "session_id",
      "turn_id",
      "created_at",
      "agent",
      "files_touched",
    ])
      assert.deepEqual(exported.sessions[0][key], metadata[key]);
    const files: Record<string, string> = {};
    const task = tasks[id];
    for (const f of [task.entry, ...Object.keys(task.allowed)]) {
      const path = "src/" + f;
      files[path] = blob("HEAD", path);
      assert.equal(
        files[path],
        readFileSync(join(base, "baseline", id, f), "utf8"),
      );
      assert.ok(
        !files[path].includes(checkpoint) && !files[path].includes(decision),
      );
    }
    assert.equal(git("ls-tree", "-r", "--name-only", "HEAD^", "--", "src"), "");
    assert.deepEqual(
      git("diff", "--name-only", "HEAD^", "HEAD").trim().split("\n").sort(),
      Object.keys(files).sort(),
    );
    if (entire) {
      const explain = (format: string) =>
        execFileSync(
          entire,
          ["checkpoint", "explain", "--commit", proof.commit, format],
          options,
        ).toString();
      assert.deepEqual(JSON.parse(explain("--json")), exported);
      assert.equal(explain("--transcript"), transcript);
    }
    return { files: Object.freeze(files), decision, checkpoint };
  } finally {
    temp.remove();
  }
}
