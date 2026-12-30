import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test, type TestContext } from "node:test";
import {
  listChecks,
  previousPull,
  listPulls,
  readText,
  scanRepository,
} from "../server/github-public.ts";
import { discoverRules } from "../shared/discover-rules.ts";

const repo = "Demo/orders";
const main = "a".repeat(40),
  history = "b".repeat(40),
  treeId = "c".repeat(40);
const metadata = {
  full_name: repo,
  private: false,
  visibility: "public",
  default_branch: "main",
};
const path = "docs/provenance/decision.json";
const bytes = readFileSync(path);
const blob = createHash("sha1")
  .update("blob " + bytes.length + "\0")
  .update(bytes)
  .digest("hex");
const item = {
  path,
  mode: "100644",
  type: "blob",
  sha: blob,
  size: bytes.length,
};
const content = {
  ...item,
  type: "file",
  encoding: "base64",
  content: bytes.toString("base64"),
};

// A test should never contact GitHub or rely on a developer's existing login.
function mock(t: TestContext, response: (url: URL) => unknown) {
  const old = process.env.DF_USE_GH;
  delete process.env.DF_USE_GH;
  t.after(() => {
    if (old === undefined) delete process.env.DF_USE_GH;
    else process.env.DF_USE_GH = old;
  });
  const calls: URL[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const target = new URL(url);
    calls.push(target);
    assert.equal(target.origin, "https://api.github.com");
    assert.equal(init.method, "GET");
    assert.equal(init.redirect, "manual");
    assert.equal(new Headers(init.headers).get("authorization"), null);
    const result = response(target);
    return result instanceof Response ? result : Response.json(result);
  });
  return calls;
}
const commits = [
  {
    sha: main,
    commit: { message: "Refactor order confirmation", tree: { sha: treeId } },
  },
];
test("scan resolves a branch once and cites the actual GitHub decision commit", async (t) => {
  const calls = mock(t, (url) => {
    if (url.pathname.endsWith("/commits"))
      return url.searchParams.has("path") ? [{ sha: history }] : commits;
    if (url.pathname.endsWith(treeId))
      return {
        sha: treeId,
        tree: [
          { ...item, path: "docs/adr/017-retry.md" },
          item,
          { ...item, path: "docs/adr/019-skip.md", mode: "120000" },
        ],
      };
    if (url.pathname.endsWith(path)) return content;
    return metadata;
  });
  const scan = await scanRepository(
    "https://github.com/demo/orders.git",
    "release/v1",
  );
  assert.equal(scan.sha, main);
  assert.equal(scan.repo, repo);
  assert.equal(scan.sources.length, 2);
  assert.equal(scan.sources[1].path, "COMMIT_EDITMSG");
  assert.equal(scan.warnings.length, 0);
  assert.equal(calls.length, 5);
  assert.equal(calls[1].searchParams.get("sha"), "refs/heads/release/v1");
  assert.equal(calls[3].searchParams.get("sha"), main);
  assert.equal(calls[3].searchParams.get("path"), path);
  assert.equal(calls[4].searchParams.get("ref"), history);
  const [candidate] = discoverRules(scan.sources);
  assert.equal(candidate.sha, history);
  assert.equal(candidate.line, 4);
  assert.equal(candidate.rules.length, 3);
});

test("only public metadata is accepted before any file or pull read", async (t) => {
  const calls = mock(t, () => ({
    ...metadata,
    private: true,
    visibility: "private",
  }));
  await Promise.all([
    assert.rejects(scanRepository(repo), /not public/),
    assert.rejects(listPulls(repo, "main"), /not public/),
    assert.rejects(readText(repo, main, path), /not public/),
    assert.rejects(listChecks(repo, main), /not public/),
  ]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].pathname, "/repos/" + repo);
  await assert.rejects(scanRepository(repo), /not public/);
  assert.equal(calls.length, 2);
});

test("rejects non-GitHub URLs, malformed refs and non-relative paths before network calls", async (t) => {
  const calls = mock(t, () => null);
  for (const name of [
    "https://github.com.example.com/O/r",
    "git@github.com:O/r",
    "http://github.com/O/r",
    "x/..",
    "O/r?x",
    "O/r/a",
    "x%2Fy/r",
  ])
    await assert.rejects(scanRepository(name), /public GitHub/);
  for (const ref of [
    "main~2",
    "--help",
    "x/../y",
    "refs//heads",
    "user?token=ignored",
  ])
    await assert.rejects(scanRepository(repo, ref), /branch/);
  for (const p of ["../foo", "/absolute", "a%3Fb", "a//b", "config?ref=main"])
    await assert.rejects(readText(repo, main, p), /relative file/);
  await assert.rejects(listChecks(repo, "trunk"), /SHA/);
  assert.equal(calls.length, 0);
});

test("reads the exact regular file and rejects unknown or inconsistent content", async (t) => {
  let tree: unknown[] = [item];
  let file: unknown = content;
  const calls = mock(t, (url) =>
    url.pathname.endsWith(main)
      ? { sha: main, tree }
      : url.pathname.endsWith(path)
        ? file
        : metadata,
  );
  assert.equal(await readText(repo, main, path), bytes.toString("utf8"));
  assert.equal(calls.at(-1)?.searchParams.get("ref"), main);
  file = { ...content, content: "aGk=" };
  await assert.rejects(readText(repo, main, path), /incomplete/);
  tree = [{ ...item, mode: "120000" }];
  await assert.rejects(readText(repo, main, path), /regular file/);
  tree = [];
  assert.equal(await readText(repo, main, path), null);
});

test("returns open PRs for the selected base and GitHub Actions runs only on the exact head", async (t) => {
  const check = {
    name: "Business rules",
    status: "completed",
    conclusion: "failure",
    head_sha: main,
    html_url: "https://github.com/" + repo + "/actions/runs/1/job/2",
    app: { slug: "github-actions" },
  };
  const pull = {
    number: 7,
    state: "open",
    title: "Retry",
    updated_at: "2026-12-29T10:42:09Z",
    base: { sha: history, ref: "main", repo: metadata },
    head: { sha: main, ref: "fix" },
  };
  const calls = mock(t, (url) => {
    if (url.pathname.endsWith("/pulls")) return [pull];
    if (url.pathname.endsWith("/git/ref/heads/main"))
      return {
        ref: "refs/heads/main",
        object: { type: "commit", sha: treeId },
      };
    if (url.pathname.endsWith("/check-runs"))
      return {
        check_runs: [
          { ...check, head_sha: history },
          { ...check, app: { slug: "other" } },
          { ...check, html_url: "https://example.org/" },
          check,
        ],
      };
    return metadata;
  });
  const [entry] = await listPulls(repo, "main");
  assert.equal(entry.head, main);
  assert.equal(
    entry.base,
    treeId,
    "the current policy branch may have advanced past the PR payload",
  );
  assert.equal(entry.url, "https://github.com/" + repo + "/pull/7");
  assert.equal(calls[1].searchParams.get("state"), "open");
  assert.equal(calls[1].searchParams.get("base"), "main");
  const checks = await listChecks(repo, main);
  assert.equal(checks.length, 1);
  assert.equal(checks[0].url, check.html_url);
  assert.equal(checks[0].conclusion, "failure");
});
test("rate limits, unavailable refs and malformed responses never expose server bodies", async (t) => {
  let status = 429;
  mock(t, () => new Response("omitted-server-data", { status }));
  await assert.rejects(
    scanRepository(repo),
    /^Error: GitHub limited [^\n]+login\.$/,
  );
  status = 404;
  await assert.rejects(
    scanRepository(repo),
    /^Error: Repository not found or not public\..+name\.$/,
  );
  status = 200;
  await assert.rejects(
    scanRepository(repo),
    /^Error: Could not read GitHub\..+again\.$/,
  );
});

test("read the prior commit only when the PR head and commit list agree", async (t) => {
  const list = [{ sha: history }, { sha: main }];
  mock(t, (url) => (url.pathname.endsWith("/commits") ? list : metadata));
  const pull = {
    number: 1,
    title: "Fix retry",
    url: "https://github.com/Demo/orders/pull/1",
    base: treeId,
    head: main,
    branch: "fix",
    updated: new Date().toISOString(),
  };
  assert.equal((await previousPull(repo, pull))?.head, history);
  list.push({ sha: treeId });
  assert.equal(await previousPull(repo, pull), null);
});
