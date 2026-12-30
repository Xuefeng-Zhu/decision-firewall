import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import type { HistorySource } from "../shared/discover-rules.ts";

export type RepoScan = {
  repo: string;
  branch: string;
  sha: string;
  sources: HistorySource[];
  warnings: string[];
  installed?: Record<string, string>;
};
export type Pull = {
  number: number;
  title: string;
  url: string;
  head: string;
  base: string;
  branch: string;
  updated: string;
};
export type Check = {
  name: string;
  status: string;
  conclusion: string | null;
  url: string;
  sha: string;
};

// Read-only and deliberately bounded. A scan reads one page of recent commits,
// one tree and up to four decision documents at their last change on this ref.
const maxDocuments = 4;
const maxFile = 512 * 1024;
const maxResponse = 3 * 1024 * 1024;
const timeout = 12000;
const run = promisify(execFile);
const repoName =
  /^([a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?)\/([a-z0-9_.-]{1,100})$/i;
const oid = /^[0-9a-f]{40}$/;
class GitHubReadError extends Error {}
const invalid =
  "GitHub returned incomplete data. Refresh the repository to try again.";

function check(ok: unknown, message = invalid): asserts ok {
  if (!ok) throw new GitHubReadError(message);
}
type Fields = Record<string, unknown>;
function object(value: unknown): value is Fields {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function validSha(value: unknown): value is string {
  return typeof value === "string" && oid.test(value);
}
function validBranch(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[\w][\w./-]{0,159}$/.test(value) &&
    !value.includes("..") &&
    value
      .split("/")
      .every(
        (s) =>
          s && !s.startsWith(".") && !s.endsWith(".lock") && !s.endsWith("."),
      )
  );
}
function validPath(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 400 &&
    value
      .split("/")
      .every(
        (part) =>
          /^[\p{L}\p{N}_. -]+$/u.test(part) && part !== ".." && part !== ".",
      )
  );
}
function normalize(input: string) {
  const message =
    "Enter a public GitHub repository as owner/repo or https://github.com/owner/repo.";
  check(typeof input === "string", message);
  const repo = input
    .trim()
    .replace(/^https:\/\/github\.com\//i, "")
    .replace(/\/$/, "")
    .replace(/\.git$/i, "");
  const parts = repoName.exec(repo);
  check(parts && parts[2] !== "." && parts[2] !== "..", message);
  return repo;
}

function failed(status: number): never {
  let message = "Could not read GitHub. Check your connection and try again.";
  if (status === 403 || status === 429)
    message =
      "GitHub limited this request. Wait before refreshing or use DF_USE_GH=1 with an existing GitHub CLI login.";
  if (status === 401)
    message =
      "GitHub rejected the CLI session. Restart without DF_USE_GH for public reads.";
  if (status === 409 || status === 422)
    message = "Check the branch name and make sure the repository has commits.";
  if (status === 301 || status === 302)
    message =
      "Use the current GitHub repository name. Redirects are not supported.";
  throw new GitHubReadError(message);
}

// Paths are assembled from validated segments by this module. Neither client
// receives arbitrary URLs, request bodies, or caller-provided headers.
async function get(endpoint: string): Promise<unknown> {
  try {
    if (process.env.DF_USE_GH === "1") {
      const { stdout } = await run(
        "gh",
        ["api", "--hostname", "github.com", "--method", "GET", endpoint],
        {
          timeout,
          maxBuffer: maxResponse,
          encoding: "utf8",
          env: {
            ...process.env,
            GH_PROMPT_DISABLED: "1",
            GH_NO_UPDATE_NOTIFIER: "1",
            GH_DEBUG: "",
          },
        },
      );
      return JSON.parse(stdout);
    }
    const request = await fetch("https://api.github.com/" + endpoint, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(timeout),
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "Decision-Firewall",
      },
    });
    if (!request.ok) {
      await request.body?.cancel();
      if (request.status === 404) return null;
      failed(request.status);
    }
    const stream = request.body?.getReader();
    check(stream);
    const chunks: Uint8Array[] = [];
    let length = 0;
    while (true) {
      const { done, value } = await stream.read();
      if (done) break;
      length += value.length;
      if (length > maxResponse) {
        await stream.cancel();
        throw new GitHubReadError(
          "GitHub returned too much data. Choose a smaller repository.",
        );
      }
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch (e) {
    if (e instanceof GitHubReadError) throw e;
    if (object(e) && e.code === "ENOENT")
      throw new GitHubReadError(
        "GitHub CLI was not found. Restart without DF_USE_GH for public reads.",
      );
    // Never expose CLI stderr, auth details, or response bodies to the app.
    const status =
      object(e) && typeof e.stderr === "string"
        ? Number(/\(HTTP (\d{3})\)/.exec(e.stderr)?.[1])
        : 0;
    if (status === 404) return null;
    failed(status);
  }
}

async function lookup(name: string) {
  const data = await get("repos/" + name);
  check(
    object(data) &&
      data.private === false &&
      data.visibility === "public" &&
      typeof data.full_name === "string" &&
      data.full_name.toLowerCase() === name.toLowerCase(),
    "Repository not found or not public. Use its current public GitHub name.",
  );
  return { repo: data.full_name, defaultBranch: data.default_branch };
}

// A PR refresh can check several files and runs together. Only concurrent
// reads share a visibility check. A subsequent refresh always checks again.
const checking = new Map<string, ReturnType<typeof lookup>>();
async function publicRepo(input: string) {
  const name = normalize(input);
  let task = checking.get(name);
  if (!task) {
    task = lookup(name).finally(() => checking.delete(name));
    checking.set(name, task);
  }
  return task;
}

async function treeAt(repo: string, sha: string) {
  const data = await get(
    "repos/" + repo + "/git/trees/" + sha + "?recursive=1",
  );
  check(object(data) && data.sha === sha && Array.isArray(data.tree));
  return { tree: data.tree as unknown[], truncated: data.truncated === true };
}

// The Contents API can resolve symlinks. Require the original file mode and
// blob id from the pinned tree, and verify that the bytes round-trip.
async function fileAt(
  repo: string,
  sha: string,
  path: string,
  expected: string,
) {
  const route = path.split("/").map(encodeURIComponent).join("/");
  const file = await get(
    "repos/" + repo + "/contents/" + route + "?ref=" + sha,
  );
  if (file === null) return null;
  check(
    object(file) &&
      file.path === path &&
      file.type === "file" &&
      file.encoding === "base64" &&
      typeof file.content === "string" &&
      typeof file.size === "number" &&
      file.size <= maxFile &&
      validSha(file.sha) &&
      expected === file.sha,
    "Expected one GitHub text file of at most 512 KiB at this commit.",
  );
  const bytes = Buffer.from(file.content, "base64");
  check(
    bytes.length === file.size &&
      createHash("sha1")
        .update("blob " + bytes.length + "\0")
        .update(bytes)
        .digest("hex") === file.sha,
  );
  const text = bytes.toString("utf8");
  check(
    !text.includes("\0") && Buffer.from(text).equals(bytes),
    "Expected a UTF-8 text file.",
  );
  return text;
}
export async function readText(
  repo: string,
  sha: string,
  path: string,
): Promise<string | null> {
  check(
    validSha(sha) && validPath(path),
    "Use a full GitHub commit SHA and a relative file path.",
  );
  const name = (await publicRepo(repo)).repo;
  const data = await treeAt(name, sha);
  const file = data.tree.find((item) => object(item) && item.path === path);
  if (!file && !data.truncated) return null;
  check(
    object(file) &&
      file.type === "blob" &&
      (file.mode === "100644" || file.mode === "100755") &&
      validSha(file.sha) &&
      typeof file.size === "number" &&
      file.size <= maxFile,
    "Could not verify a regular file up to 512 KiB in the GitHub tree.",
  );
  return fileAt(name, sha, path, file.sha);
}

function priority(path: string) {
  if (path === "docs/provenance/decision.json") return 0;
  if (
    /(?:^|\/)(?:adrs?|decisions?|architecture-decision-records?|rfcs?)\/[^/].*\.mdx?$/i.test(
      path,
    )
  )
    return 1;
  if (
    /(?:^|\/)(?:adr[-_\d ].*|decisions?|business[-_ ]rules)\.mdx?$/i.test(path)
  )
    return 2;
  if (/(?:^|\/)decision\.json$/i.test(path)) return 3;
  if (/(?:^|\/)transcript\.jsonl$/i.test(path)) return 4;
  return 5;
}
export async function scanRepository(
  input: string,
  branch?: string,
): Promise<RepoScan> {
  check(
    branch === undefined || typeof branch === "string",
    "Use a GitHub branch name.",
  );
  const requested = branch?.trim();
  check(
    !requested || validBranch(requested),
    "Use a GitHub branch name such as main or release/v1.",
  );
  const { repo, defaultBranch } = await publicRepo(input);
  const ref = requested || defaultBranch;
  check(validBranch(ref), "Choose a supported GitHub branch.");
  const root = "repos/" + repo;
  const history = await get(
    root +
      "/commits?sha=" +
      encodeURIComponent("refs/heads/" + ref) +
      "&per_page=30",
  );
  check(
    Array.isArray(history) && history.length > 0,
    "Branch not found. Check the branch name and try again.",
  );
  const messages: HistorySource[] = history.map((item) => {
    check(
      object(item) &&
        validSha(item.sha) &&
        object(item.commit) &&
        typeof item.commit.message === "string",
    );
    return {
      path: "COMMIT_EDITMSG",
      sha: item.sha,
      text: item.commit.message.slice(0, 8192),
    };
  });
  const sha = messages[0].sha;
  const treeId = history[0].commit.tree?.sha;
  check(validSha(treeId));
  const warnings: string[] = [];
  const data = await treeAt(repo, treeId);
  if (data.truncated)
    warnings.push(
      "GitHub returned a partial tree. Some decision files could be missing.",
    );
  const docs: { path: string; sha: string }[] = [];
  for (const item of data.tree) {
    if (
      !object(item) ||
      !validPath(item.path) ||
      item.type !== "blob" ||
      item.mode !== "100644" ||
      priority(item.path) === 5
    )
      continue;
    if (
      typeof item.size !== "number" ||
      item.size > maxFile ||
      !validSha(item.sha)
    ) {
      warnings.push(
        "Skipped a decision file over 512 KiB or without a complete blob reference.",
      );
      continue;
    }
    docs.push({ path: item.path, sha: item.sha });
  }
  docs.sort(
    (a, b) =>
      priority(a.path) - priority(b.path) || b.path.localeCompare(a.path),
  );
  const seen = new Set<string>();
  const selected = docs.filter(({ sha }) => {
    if (seen.has(sha)) return false;
    seen.add(sha);
    return true;
  });
  if (selected.length > maxDocuments)
    warnings.push(
      "Scanned the first four distinct decision files. Other files were not examined.",
    );
  const sources: HistorySource[] = [];
  for (const doc of selected.slice(0, maxDocuments)) {
    const changes = await get(
      root +
        "/commits?sha=" +
        sha +
        "&path=" +
        encodeURIComponent(doc.path) +
        "&per_page=1",
    );
    check(Array.isArray(changes) && validSha(changes[0]?.sha));
    const commit = changes[0].sha;
    const text = await fileAt(repo, commit, doc.path, doc.sha);
    check(text !== null);
    sources.push({ path: doc.path, sha: commit, text });
  }
  sources.push(...messages);
  const installed: Record<string, string> = {};
  for (const record of data.tree) {
    if (
      object(record) &&
      typeof record.path === "string" &&
      record.mode === "100644" &&
      validSha(record.sha) &&
      [
        ".github/workflows/decision-firewall.yml",
        ".decision-firewall/engine/run.mjs",
        ".decision-firewall/shared/assessment.ts",
        ".decision-firewall/policy.json",
      ].includes(record.path)
    )
      installed[record.path] = record.sha;
  }
  return {
    repo,
    branch: ref,
    sha,
    sources,
    warnings: [...new Set(warnings)],
    installed,
  };
}

export async function listPulls(repo: string, branch: string): Promise<Pull[]> {
  check(validBranch(branch), "Use a valid base branch.");
  const target = (await publicRepo(repo)).repo;
  const data = await get(
    "repos/" +
      target +
      "/pulls?state=open&base=" +
      encodeURIComponent(branch) +
      "&sort=updated&direction=desc&per_page=30",
  );
  check(Array.isArray(data));
  if (!data.length) return [];
  // The PR payload can retain the original branch point after a review
  // policy lands on the target. Use the current target for local replays.
  const ref = await get("repos/" + target + "/git/ref/heads/" + branch);
  check(
    object(ref) &&
      ref.ref === "refs/heads/" + branch &&
      object(ref.object) &&
      ref.object.type === "commit" &&
      validSha(ref.object.sha),
  );
  const policyBase = ref.object.sha;
  return data.map((entry) => {
    check(
      object(entry) &&
        entry.state === "open" &&
        typeof entry.number === "number" &&
        Number.isSafeInteger(entry.number) &&
        entry.number > 0 &&
        typeof entry.title === "string" &&
        object(entry.base) &&
        entry.base.ref === branch &&
        object(entry.base.repo) &&
        entry.base.repo.full_name === target &&
        validSha(entry.base.sha) &&
        object(entry.head) &&
        validSha(entry.head.sha) &&
        typeof entry.head.ref === "string" &&
        typeof entry.updated_at === "string" &&
        Number.isFinite(Date.parse(entry.updated_at)),
    );
    return {
      number: entry.number,
      title: entry.title,
      url: "https://github.com/" + target + "/pull/" + entry.number,
      head: entry.head.sha,
      base: policyBase,
      branch: entry.head.ref,
      updated: entry.updated_at,
    };
  });
}

export async function listChecks(repo: string, sha: string): Promise<Check[]> {
  check(validSha(sha), "Use a full GitHub commit SHA.");
  const target = (await publicRepo(repo)).repo;
  const data = await get(
    "repos/" +
      target +
      "/commits/" +
      sha +
      "/check-runs?filter=latest&per_page=100",
  );
  check(object(data) && Array.isArray(data.check_runs));
  const checks: Check[] = [];
  for (const entry of data.check_runs) {
    if (
      !object(entry) ||
      !object(entry.app) ||
      entry.app.slug !== "github-actions" ||
      entry.head_sha !== sha
    )
      continue;
    const prefix = "https://github.com/" + target + "/actions/runs/";
    if (
      typeof entry.html_url !== "string" ||
      !entry.html_url.startsWith(prefix) ||
      !/^\d+(?:\/job\/\d+)?$/.test(entry.html_url.slice(prefix.length))
    )
      continue;
    check(
      typeof entry.name === "string" &&
        typeof entry.status === "string" &&
        (entry.conclusion === null || typeof entry.conclusion === "string"),
    );
    checks.push({
      name: entry.name,
      status: entry.status,
      conclusion: entry.conclusion,
      url: entry.html_url,
      sha,
    });
  }
  return checks;
}

// Replay the prior commit only if the GitHub list ends at this exact PR
// head. Do not infer a parent from a partial or racing response.
export async function previousPull(
  repo: string,
  pull: Pull,
): Promise<Pull | null> {
  check(
    validSha(pull.head) && Number.isSafeInteger(pull.number) && pull.number > 0,
  );
  const target = (await publicRepo(repo)).repo;
  const commits = await get(
    "repos/" + target + "/pulls/" + pull.number + "/commits?per_page=30",
  );
  check(Array.isArray(commits));
  const prev = commits.at(-2);
  if (
    !prev ||
    commits.at(-1)?.sha !== pull.head ||
    !validSha(prev.sha) ||
    prev.sha === pull.head
  )
    return null;
  const updated = prev.commit?.committer?.date;
  return {
    ...pull,
    head: prev.sha,
    updated:
      typeof updated === "string" && Number.isFinite(Date.parse(updated))
        ? updated
        : pull.updated,
  };
}
