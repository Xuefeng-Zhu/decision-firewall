import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { bundle, decide, digest, installer } from "../server/pr-install.ts";
import { materialize } from "../server/proposals.ts";
import { discoverRules } from "../shared/discover-rules.ts";
import { checkName, orderPath, type Binding } from "../shared/pr.ts";

const repo = "synthetic/shop";
const branch = "checks/retry";
const order: Binding = { mode: "order", file: orderPath };
const config: Binding = { mode: "json", file: "config/limits.json" };
const sourcePath = "docs/provenance/decision.json";
const sourceText = readFileSync(
  new URL("../" + sourcePath, import.meta.url),
  "utf8",
);

test("only confirmed and resolved decisions with a supported target produce an installable policy", () => {
  const [source] = discoverRules([
    { path: sourcePath, text: sourceText, sha: "1".repeat(40) },
  ]);
  const input = {
    reviewer: "Reviewer",
    target: order,
    rules: source.rules,
    confirmed: true,
  };
  const make = (options: Partial<typeof input>, conflict = false) =>
    decide(repo, branch, { ...source, conflict }, 1, { ...input, ...options });
  assert.throws(() => make({ confirmed: false }), /Confirm/);
  assert.throws(() => make({}, true), /resolve/);
  assert.throws(() => make({ reviewer: " " }), /Reviewer/);
  assert.throws(
    () => make({ rules: source.rules.slice(0, 1) }),
    /Order replay/,
  );
  assert.throws(
    () => make({ target: { mode: "order", file: "other.mjs" } }),
    /Order replay/,
  );
  for (const file of [
    "/limits.json",
    "../limits.json",
    "limits.js",
    "src//limits.json",
  ]) {
    assert.throws(
      () => make({ target: { mode: "json", file } }),
      /relative JSON/,
    );
  }
  const active = make({});
  assert.equal(active.id, make({}).id);
  assert.notEqual(active.id, make({ target: config }).id);
  assert.equal(
    decide(repo, branch, { ...source, conflict: true }, 1, {
      ...input,
      resolved: true,
    }).id,
    active.id,
  );
});

// Replay the generated bash step verbatim. Git only accepts file transports,
// and a local URL rewrite maps the mock GitHub repository to the test folder.
function install(
  t: TestContext,
  target: Binding,
  stale?: "policy" | "decision",
) {
  const root = mkdtempSync(join(tmpdir(), "df-installer-"));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const cwd = join(root, "repo");
  mkdirSync(cwd);
  const env = {
    PATH: process.env.PATH,
    HOME: root,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_ALLOW_PROTOCOL: "file",
    GIT_TERMINAL_PROMPT: "0",
    GIT_CEILING_DIRECTORIES: root,
    GIT_AUTHOR_NAME: "Test reviewer",
    GIT_AUTHOR_EMAIL: "reviewer@example.invalid",
    GIT_COMMITTER_NAME: "Test reviewer",
    GIT_COMMITTER_EMAIL: "reviewer@example.invalid",
  };
  const git = (args: string[], input?: string) =>
    execFileSync("git", args, {
      cwd,
      env,
      input,
      encoding: "utf8",
      timeout: 10000,
      stdio: "pipe",
    }).trim();
  const write = (path: string, data: string) => {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), data);
  };
  const commit = (message: string) => {
    git(["add", "."]);
    git(["commit", "-qm", message]);
    return git(["rev-parse", "HEAD"]);
  };
  git(["init", "--quiet", "--template=", "--initial-branch=" + branch]);
  git(["config", "uploadpack.allowFilter", "true"]);
  const path = target.mode === "order" ? sourcePath : "docs/adr/limits.md";
  const text =
    target.mode === "order" ? sourceText : "credits.limit must not exceed 30.";
  write(path, text);
  const sha = commit("Record business decision");
  const [candidate] = discoverRules([
    {
      path,
      text,
      sha: stale ? "4727a4281cde24a0b78feed25bdd01a3dddb41dc" : sha,
    },
  ]);
  const decision = decide(repo, branch, candidate, 1, {
    reviewer: "Sam",
    rules: candidate.rules,
    target,
    confirmed: true,
  });
  const patch = installer(decision);
  git(["apply", "--check", "-"], patch);
  git(["apply", "--whitespace=error-all", "-"], patch);
  for (const [path, content] of Object.entries(bundle(decision))) {
    assert.equal(readFileSync(join(cwd, path), "utf8"), content);
  }
  const file = ".github/workflows/decision-firewall.yml";
  const workflow = readFileSync(join(cwd, file), "utf8");
  assert.ok(workflow.includes(checkName(decision.id)));
  assert.ok(workflow.includes(JSON.stringify(branch)));
  assert.match(workflow, /permissions:\n  contents: read/);
  assert.match(workflow, /repository.private == false/);
  assert.doesNotMatch(
    workflow,
    /pull_request_target|npm install|npm ci|checkout@/,
  );
  assert.ok(workflow.includes("TARGET: '" + target.file + "'"));
  const script = workflow
    .split("        run: |\n")[1]
    .replace(/^          /gm, "");
  if (stale === "decision") write(sourcePath, "{}");
  if (stale === "policy") write(".decision-firewall/policy.json", "{}");
  const base = commit("Install approved checks");
  git(["switch", "-qc", "candidate"]);
  const change = (data: string | null | undefined) => {
    if (data === null) rmSync(join(cwd, target.file));
    else if (data !== undefined) write(target.file, data);
    else symlinkSync("../" + path, join(cwd, target.file));
    const head = commit("Change candidate");
    git(["update-ref", "refs/pull/17/head", head]);
    const event = git([
      "commit-tree",
      git(["rev-parse", "HEAD^{tree}"]),
      "-p",
      base,
      "-p",
      head,
      "-m",
      "Synthetic pull request event",
    ]);
    git(["update-ref", "refs/pull/17/merge", event]);
    return head;
  };
  const run = (
    head: string,
    event = git(["rev-parse", "refs/pull/17/merge"]),
  ) => {
    const dir = mkdtempSync(join(root, "job-"));
    const summary = join(dir, "summary.md");
    const job = spawnSync("bash", ["-c", script], {
      cwd: dir,
      encoding: "utf8",
      timeout: 20000,
      env: {
        ...env,
        GIT_CONFIG_COUNT: "1",
        GIT_CONFIG_KEY_0: "url." + pathToFileURL(cwd).href + ".insteadOf",
        GIT_CONFIG_VALUE_0: "https://github.com/" + repo + ".git",
        GITHUB_REPOSITORY: repo,
        GITHUB_STEP_SUMMARY: summary,
        PR_NUMBER: "17",
        GITHUB_SHA: event,
        DF_HEAD_SHA: head,
        TARGET: target.file,
      },
    });
    assert.ifError(job.error);
    return {
      code: job.status,
      output: job.stdout + job.stderr,
      summary: existsSync(summary) ? readFileSync(summary, "utf8") : "",
    };
  };
  return { run, change, write };
}

test("order workflow uses trusted base checks on each new PR head, never the candidate's policy or runner", (t) => {
  const { run, change, write } = install(t, order);
  write(".decision-firewall/policy.json", "{}");
  write(
    ".decision-firewall/engine/run.mjs",
    'throw Error("candidate runner");',
  );
  write(
    ".decision-firewall/shared/assessment.ts",
    'throw Error("candidate evaluator");',
  );
  const quiet = materialize("quiet");
  const first = change(quiet.after);
  const failed = run(first);
  assert.equal(failed.code, 1, failed.output);
  assert.ok(failed.summary.includes(quiet.resultHash));
  assert.match(failed.summary, /Rule v1 · [a-f0-9]{64}/);
  assert.match(failed.summary, /shipments \(count\) \| 1 \| 2 \| fail/);
  const second = change(materialize("fixed").after);
  const stale = run(first);
  assert.notEqual(stale.code, 0);
  assert.equal(stale.code, 2);
  assert.match(stale.summary, /Incomplete.*changed after the event/);
  assert.equal(run(second, "0".repeat(40)).code, 2);
  const passed = run(second);
  assert.equal(passed.code, 0, passed.output);
  assert.ok(passed.summary.includes(second));
  assert.match(passed.summary, /shipments \(count\) \| 1 \| 1 \| pass/);
  const unsupported = run(change("// pending review"));
  assert.equal(unsupported.code, 2, unsupported.output);
  assert.match(unsupported.summary, /No code ran/);
});

test("JSON workflow measures the designated file at the head and blocks incomplete evidence", (t) => {
  const { run, change } = install(t, config);
  for (const [data, code] of [
    ['{"credits":{"limit":31}}', 1],
    ['{"credits":{"limit":30}}', 0],
    ["{}", 2],
    [" ".repeat(512 * 1024 + 1), 2],
    [null, 2], // missing
    [undefined, 2], // symlink
  ] as const) {
    const result = run(change(data));
    assert.equal(result.code, code, result.output);
    if (code !== 2) {
      assert.match(result.summary, /JSON configuration check/);
      assert.ok(data && result.summary.includes(digest(data)));
    } else {
      assert.match(result.summary, /incomplete/i);
      if (data == null)
        assert.doesNotMatch(result.summary, /JSON configuration check/);
    }
  }
});

test("a generated update patch replaces only matching workflow files and adds the reviewed policy", async (t) => {
  const { pendingOrderExample, installedManifest } =
    await import("../server/pr-install.ts");
  const dir = mkdtempSync(join(tmpdir(), "df-patch-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const prev = pendingOrderExample();
  const [source] = discoverRules([
    { path: sourcePath, sha: "1".repeat(40), text: sourceText },
  ]);
  const active = decide(repo, branch, source, 1, {
    reviewer: "Test reviewer",
    rules: source.rules,
    target: order,
    confirmed: true,
  });
  for (const [file, content] of Object.entries(prev)) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), content);
  }
  const patch = installer(active, prev);
  assert(!patch.includes("+++ b/.decision-firewall/engine/run.mjs"));
  const file = ".github/workflows/decision-firewall.yml";
  const apply = (check = false) =>
    spawnSync("git", ["apply", ...(check ? ["--check"] : []), "-"], {
      input: patch,
      cwd: dir,
      encoding: "utf8",
    });
  writeFileSync(join(dir, file), "# changed locally\n");
  assert.notEqual(apply(true).status, 0);
  writeFileSync(join(dir, file), prev[file]);
  const result = apply();
  assert.equal(result.status, 0, result.stderr);
  const files = bundle(active);
  assert.equal(Object.keys(installedManifest(files)).length, 4);
  for (const [path, content] of Object.entries(files))
    assert.equal(readFileSync(join(dir, path), "utf8"), content);
});

test("fixture review fails closed when its base approval or Entire decision changes", (t) => {
  for (const stale of ["decision", "policy"] as const) {
    const { run, change } = install(t, order, stale);
    const result = run(change(materialize("fixed").after));
    assert.equal(result.code, 2, result.output);
    assert.match(
      result.summary,
      stale === "decision"
        ? /Incomplete.*changed Entire decision/
        : /Incomplete.*approved policy changed/,
    );
    assert.doesNotMatch(result.output, /"verdict":"passed"/);
  }
});
