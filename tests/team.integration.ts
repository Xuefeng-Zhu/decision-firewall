// Explicit test entry point. Uses "convex run --identity" on a disposable,
// loopback-only deployment and checks a real reactive query with --watch.
// No WorkOS sign-in, account credentials or hosted services are involved.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import {
  copyFileSync,
  mkdirSync,
  writeFileSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { ConvexHttpClient } from "convex/browser";
import {
  getFunctionName,
  makeFunctionReference,
  type FunctionArgs,
  type FunctionReturnType,
} from "convex/server";
import { fixtureProvider } from "./team-provider.ts";
import { teamApi } from "../teams/api.ts";
import { approve, evaluate, readCase } from "../shared/cases.ts";

const mode = process.argv[2];
assert(
  !mode || mode === "--browser" || mode === "--test-provider",
  "Unsupported team test mode.",
);
const host = "127.0.0.1";
const build = "precompiled-2026-12-21-26984c6";
const binary = process.env.DF_CONVEX_BINARY
  ? resolve(process.env.DF_CONVEX_BINARY)
  : join(
      homedir(),
      ".cache",
      "convex",
      "binaries",
      build,
      "convex-local-backend",
    );
const cli = resolve("node_modules/convex/bin/main.js");
async function freePort() {
  const server = createServer().listen(0, host);
  await once(server, "listening");
  const endpoint = server.address();
  assert(endpoint && typeof endpoint !== "string");
  server.close();
  await once(server, "close");
  return endpoint.port;
}
const port = await freePort();
let site = await freePort();
while (site === port) site = await freePort();
const base = "http://" + host + ":" + port;
const scratch = mkdtempSync(resolve("teams/.integration-"));
const project = join(scratch, "project");
const env = {
  HOME: scratch,
  PATH: process.env.PATH,
  CI: "1",
  RUST_LOG: "error",
  CONVEX_PROVISION_HOST: "http://127.0.0.1:1",
  CONVEX_VERSION_API_ORIGIN: "http://127.0.0.1:1",
};
const name = "dfteam" + randomBytes(6).toString("hex");
const instance = [
  "--instance-name",
  name,
  "--instance-secret",
  randomBytes(32).toString("hex"),
];
const initial = spawnSync(binary, ["keygen", "admin-key", ...instance], {
  env,
  encoding: "utf8",
});
if (initial.status !== 0 || !initial.stdout?.trim()) {
  rmSync(scratch, { force: true, recursive: true });
  throw new Error(
    "Install the pinned Convex backend first. See docs/convex.md.",
  );
}
const local = {
  ...env,
  CONVEX_SELF_HOSTED_URL: base,
  CONVEX_SELF_HOSTED_ADMIN_KEY: initial.stdout.trim(),
};
const backend = spawn(
  binary,
  [
    "--disable-beacon",
    "--control-plane-url",
    env.CONVEX_PROVISION_HOST,
    "--interface",
    host,
    "--port",
    String(port),
    "--site-proxy-port",
    String(site),
    ...instance,
    "--local-storage",
    "storage",
    "teams.sqlite3",
  ],
  { cwd: scratch, env, stdio: "ignore" },
);
function start(...args: string[]) {
  assert.equal(backend.exitCode, null);
  return spawn(process.execPath, [cli, ...args], {
    cwd: project,
    env: local,
    stdio: ["ignore", "pipe", "pipe"],
  });
}
async function command(...args: string[]) {
  const cli = start(...args);
  let stdout = "",
    stderr = "";
  cli.stdout.on("data", (b) => (stdout += b));
  cli.stderr.on("data", (b) => (stderr += b));
  const [status] = await once(cli, "close");
  if (status !== 0)
    throw new Error(
      stderr.replaceAll(local.CONVEX_SELF_HOSTED_ADMIN_KEY, "[redacted]"),
    );
  return stdout;
}
const clientId = "client_SYNTHETICLOCAL";
function identity(who: string) {
  return JSON.stringify({
    name: who,
    subject: "user_synthetic_" + who,
    issuer: "https://api.workos.com/user_management/" + clientId,
  });
}
function as(who: string) {
  return async function <K extends keyof typeof teamApi>(
    name: K,
    args: FunctionArgs<(typeof teamApi)[K]>,
  ): Promise<FunctionReturnType<(typeof teamApi)[K]>> {
    const result = await command(
      "run",
      "--identity",
      identity(who),
      getFunctionName(teamApi[name]),
      JSON.stringify(args),
    );
    return result.trim() ? JSON.parse(result) : null;
  };
}
async function waitFor(fn: () => boolean, reason: string) {
  for (let i = 0; i < 100; i++) {
    if (fn()) return;
    await sleep(75);
  }
  throw new Error(reason);
}
const owner = as("Avery"),
  editor = as("Riley"),
  viewer = as("Sam"),
  outside = as("Alex");
try {
  let ready = false;
  for (let i = 0; i < 120; i++) {
    const response = await fetch(base + "/instance_name", {
      redirect: "error",
      signal: AbortSignal.timeout(500),
    }).catch(() => null);
    if (response) {
      assert.equal(await response.text(), name);
      ready = true;
      break;
    }
    await sleep(100);
  }
  assert(ready, "The disposable Convex backend did not start.");
  mkdirSync(project);
  for (const f of ["package.json", "convex.json", "api.ts"])
    copyFileSync(join("teams", f), join(project, f));
  mkdirSync(join(scratch, "shared"));
  mkdirSync(join(scratch, "server"));
  for (const f of [
    "shared/assessment.ts",
    "shared/hash.ts",
    "shared/cases.ts",
    "server/sentry-read.ts",
  ])
    copyFileSync(f, join(scratch, f));
  const provider = mode ? fixtureProvider(name) : undefined;
  const functions = join(project, "convex");
  mkdirSync(functions);
  for (const f of ["team.ts", "schema.ts", "sentry.ts"]) {
    copyFileSync(resolve("teams/convex", f), join(functions, f));
  }
  if (provider) {
    writeFileSync(
      join(functions, "auth.config.ts"),
      "export default " + JSON.stringify(provider.config) + ";",
    );
  } else {
    copyFileSync(
      "teams/convex/auth.config.ts",
      join(functions, "auth.config.ts"),
    );
    await command("env", "set", "WORKOS_CLIENT_ID", clientId);
  }
  await command(
    "dev",
    "--once",
    "--typecheck",
    "disable",
    "--codegen",
    "disable",
    "--tail-logs",
    "disable",
  );
  const anon = new ConvexHttpClient(base, { logger: false });
  await assert.rejects(anon.query(teamApi.list, {}), /Sign in with WorkOS/);
  await assert.rejects(
    anon.mutation(teamApi.create, { name: "Unauthenticated" }),
    /Sign in with WorkOS/,
  );
  if (provider) {
    // Both identities must be accepted by this specific empty deployment before
    // Playwright is started. No backend administrator credentials are forwarded.
    for (const token of [provider.owner, provider.editor]) {
      const account = new ConvexHttpClient(base, { logger: false });
      account.setAuth(token);
      assert.deepEqual(await account.query(teamApi.list, {}), []);
    }
    console.log(
      "PASS  Disposable test issuer · two authenticated accounts on loopback",
    );
    if (mode === "--browser") {
      const test = spawn(
        process.execPath,
        ["--import", "tsx", "tests/collaboration.browser.ts"],
        {
          stdio: "inherit",
          env: {
            PATH: env.PATH,
            HOME: scratch,
            CI: "1",
            DF_TEAM_URL: base,
            DF_TEAM_FIXTURE_INSTANCE: name,
            DF_TEAM_OWNER_TOKEN: provider.owner,
            DF_TEAM_EDITOR_TOKEN: provider.editor,
            DF_CHROMIUM: process.env.DF_CHROMIUM,
          },
        },
      );
      const [exit] = await once(test, "exit");
      assert.equal(exit, 0, "Browser team test failed.");
    }
  } else {
    await runChecks(anon);
  }
} finally {
  if (backend.exitCode === null && !backend.signalCode) {
    backend.kill();
    await once(backend, "exit");
  }
  rmSync(scratch, { force: true, recursive: true });
}

async function runChecks(anon: ConvexHttpClient) {
  const teamId = await owner("create", { name: "Order reviews" });
  const scope = { teamId };
  const other = { teamId: await outside("create", { name: "Another team" }) };
  assert.deepEqual(await owner("list", {}), [
    { name: "Order reviews", id: teamId, role: "owner" },
  ]);
  await assert.rejects(outside("detail", scope), /do not have access/);
  console.log("PASS  Anonymous denial and isolated team listing");
  const first = await owner("invite", { ...scope, role: "editor" });
  assert.match(first.token, /^[a-f0-9]{64}$/);
  assert(Math.abs(first.expiresAt - Date.now() - 86400000) < 30000);
  const links = (await owner("detail", scope)).invites;
  assert.equal(links.length, 1);
  assert(!JSON.stringify(links).includes(first.token));
  await assert.rejects(
    outside("revoke", { ...other, inviteId: links[0].id }),
    /Invitation unavailable/,
  );
  await owner("revoke", { ...scope, inviteId: links[0].id });
  await assert.rejects(
    editor("join", { token: first.token }),
    /invalid, expired or already used/,
  );
  const ed = await owner("invite", { ...scope, role: "editor" });
  const view = await owner("invite", { ...scope, role: "viewer" });
  assert.equal(await editor("join", { token: ed.token }), teamId);
  assert.equal(await viewer("join", { token: view.token }), teamId);
  await assert.rejects(
    outside("join", { token: ed.token }),
    /invalid, expired or already used/,
  );
  await assert.rejects(
    editor("invite", { ...scope, role: "editor" }),
    /Only the team owner/,
  );
  const detail = await editor("detail", scope);
  assert.equal(detail.members.length, 3);
  assert.equal(detail.role, "editor");
  assert.equal(detail.invites.length, 0);
  await assert.rejects(editor("deleteTeam", scope), /Only the team owner/);
  await assert.rejects(owner("deleteTeam", scope), /Remove other members/);
  console.log("PASS  One-use links, revocation and membership roles");
  const sample = { ...scope, eventId: "a".repeat(32) };
  const event = JSON.stringify(sample);
  await assert.rejects(
    anon.query(makeFunctionReference<"query">("sentry:status"), scope),
    /Sign in with WorkOS/,
  );
  await assert.rejects(
    anon.action(makeFunctionReference<"action">("sentry:read"), sample),
    /Sign in with WorkOS/,
  );
  for (const who of ["Sam", "Avery"]) {
    const args = ["run", "--identity", identity(who)];
    assert.deepEqual(
      JSON.parse(
        await command(...args, "sentry:status", JSON.stringify(scope)),
      ),
      { enabled: false },
    );
    await assert.rejects(
      command(...args, "sentry:read", event),
      /Sentry is unavailable/,
    );
  }
  await assert.rejects(
    command(
      "run",
      "--identity",
      identity("Alex"),
      "sentry:status",
      JSON.stringify(scope),
    ),
    /do not have access/,
  );
  await assert.rejects(
    command("run", "--identity", identity("Alex"), "sentry:read", event),
    /do not have access/,
  );
  console.log(
    "PASS  Sentry disabled without config and denied outside the team",
  );
  const fixture = (suffix: string) =>
    JSON.parse(readFileSync("fixtures/review-" + suffix + ".json", "utf8"));
  const approved = await approve(fixture("policy"));
  const initial = { ...scope, json: JSON.stringify(approved), previous: null };
  await assert.rejects(viewer("publish", initial), /Only an owner or editor/);
  const head = await editor("publish", initial);
  const ref = { ...scope, reviewId: approved.id };
  await assert.rejects(outside("review", ref), /do not have access/);
  await assert.rejects(
    outside("review", { ...other, reviewId: approved.id }),
    /Review unavailable/,
  );
  const current = await viewer("review", ref);
  assert.deepEqual(await readCase(current.json), approved);
  assert.equal(current.head, head);
  await assert.rejects(owner("publish", initial), /shared review changed/);
  const next = await evaluate(approved, [
    { label: "quiet", evidence: fixture("quiet") },
    { label: "fixed", evidence: fixture("fixed") },
  ]);
  const tampered = structuredClone(next);
  tampered.runs[0].candidates[0].assessment.verdict = "passed";
  await assert.rejects(
    editor("publish", {
      ...scope,
      json: JSON.stringify(tampered),
      previous: head,
    }),
    /failed verification/,
  );
  const alternate = await evaluate(approved, [
    { label: "other", evidence: fixture("fixed") },
  ]);
  const competing = await Promise.allSettled([
    editor("publish", { ...scope, json: JSON.stringify(next), previous: head }),
    owner("publish", {
      ...scope,
      json: JSON.stringify(alternate),
      previous: head,
    }),
  ]);
  assert.equal(competing.filter((r) => r.status === "fulfilled").length, 1);
  const rejected = competing.find((r) => r.status === "rejected");
  assert.match(String(rejected?.reason), /shared review changed/);
  const after = await owner("review", ref);
  const stored = await readCase(after.json);
  assert.equal(stored.runs.length, 1);
  const branch = stored.runs[0].id === next.runs[0].id ? alternate : next;
  await assert.rejects(
    editor("publish", {
      ...scope,
      json: JSON.stringify(await approve(fixture("policy"), branch)),
      previous: after.head,
    }),
    /Only a new approval or run/,
  );
  console.log(
    "PASS  Verified history, independent assessment and concurrent update handling",
  );
  const watching = start(
    "run",
    "--watch",
    "--identity",
    identity("Riley"),
    "team:review",
    JSON.stringify(ref),
  );
  let stream = "";
  watching.stdout.on("data", (b) => (stream += b));
  try {
    await waitFor(
      () => stream.includes(after.head),
      "Initial live query missing",
    );
    await viewer("comment", { ...ref, text: "Recheck all retries" });
    await waitFor(
      () => stream.includes("Recheck all retries"),
      "Reactive update did not arrive",
    );
  } finally {
    watching.kill();
  }
  const [note] = (await owner("review", ref)).comments;
  assert.match(note.author, /Sam/);
  assert.equal(note.text, "Recheck all retries");
  assert(note.createdAt > 0);
  console.log(
    "PASS  A viewer comment arrived through an editor’s WebSocket subscription",
  );
  const memberId = detail.members.find((m) => m.role === "editor")!.id;
  await assert.rejects(
    outside("remove", { ...other, memberId }),
    /Choose another team member/,
  );
  await owner("setRole", { ...scope, memberId, role: "viewer" });
  assert.equal((await editor("detail", scope)).role, "viewer");
  await assert.rejects(editor("publish", initial), /Only an owner or editor/);
  await owner("remove", { ...scope, memberId });
  await assert.rejects(editor("review", ref), /do not have access/);
  await assert.rejects(
    editor("comment", { ...ref, text: "removed" }),
    /do not have access/,
  );
  await assert.rejects(
    viewer("deleteReview", { ...ref, previous: after.head }),
    /Only the team owner/,
  );
  await assert.rejects(
    owner("deleteReview", { ...ref, previous: head }),
    /shared review changed/,
  );
  await assert.rejects(owner("deleteTeam", scope), /Remove all shared reviews/);
  await owner("deleteReview", { ...ref, previous: after.head });
  assert.deepEqual((await viewer("detail", scope)).reviews, []);
  await assert.rejects(viewer("review", ref), /Review unavailable/);
  console.log("PASS  Role changes, removal and owner-only cloud deletion");
  await assert.rejects(owner("leaveTeam", scope), /owner cannot leave/);
  await assert.rejects(outside("leaveTeam", scope), /do not have access/);
  assert.equal(await viewer("leaveTeam", scope), null);
  await assert.rejects(viewer("detail", scope), /do not have access/);
  assert.deepEqual(await viewer("list", {}), []);
  const ownerOnly = await owner("detail", scope);
  assert.deepEqual(
    ownerOnly.members.map((m) => m.role),
    ["owner"],
  );
  console.log("PASS  Leaving removes only the caller’s non-owner membership");
  const pending = await owner("invite", { ...scope, role: "viewer" });
  assert.equal(await owner("deleteTeam", scope), null);
  await assert.rejects(
    viewer("join", { token: pending.token }),
    /invalid, expired or already used/,
  );
  assert.deepEqual(await owner("list", {}), []);
  await assert.rejects(owner("detail", scope), /do not have access/);
  assert.equal((await outside("detail", other)).name, "Another team");
  console.log(
    "PASS  Empty team deletion removed membership and pending invitations",
  );
}
