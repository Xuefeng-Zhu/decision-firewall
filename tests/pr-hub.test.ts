// Only GitHub is replaced. The scanner, approval policy, SQLite ledger,
// installed check generator and retry runner are the application's own.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import type { Check, Pull } from "../server/github-public.ts";
import { ReviewHub, scope } from "../server/pr.ts";
import { listProposals } from "../server/proposals.ts";
import { checkName, orderPath, type Project } from "../shared/pr.ts";

const [, quiet, fixed] = listProposals();
const repo = "example/orders";
const source = {
  path: "docs/provenance/decision.json",
  sha: "1".repeat(40),
  text: readFileSync("docs/provenance/decision.json", "utf8"),
};
const pull: Pull = {
  number: 28,
  title: "Allow retries",
  url: "https://github.com/example/orders/pull/28",
  base: "2".repeat(40),
  head: "3".repeat(40),
  branch: "repair",
  updated: "2026-12-29T00:00:00Z",
};
const fix = "4".repeat(40);
function action(project: Project, name: string) {
  return {
    action: name,
    scope: scope(project),
    sha: project.sha,
    version: project.decisions[0]?.version ?? 0,
  };
}
function approval(project: Project, fields: Record<string, unknown> = {}) {
  const first = project.candidates[0];
  return {
    ...action(project, "approve"),
    id: first.id,
    approval: {
      reviewer: "Synthetic reviewer",
      confirmed: true,
      rules: first.rules,
      target: { mode: "order", file: orderPath },
      ...fields,
    },
  };
}
function setup(t: TestContext, path = ":memory:") {
  const mock = {
    sources: [source],
    sha: pull.base,
    pulls: [pull],
    checks: [] as Check[],
    files: new Map([
      [pull.head, quiet.after],
      [fix, fixed.after],
    ]),
    reads: [] as string[][],
    scans: 0,
    poll: 0,
    checkOutage: false,
    async scanRepository(repo: string, branch = "main") {
      mock.scans++;
      return {
        repo,
        branch,
        sha: mock.sha,
        sources: mock.sources,
        warnings: [],
      };
    },
    async listPulls() {
      return mock.pulls;
    },
    async readText(repo: string, sha: string, file: string) {
      mock.reads.push([repo, sha, file]);
      return mock.files.get(sha) ?? null;
    },
    async listChecks() {
      mock.poll++;
      if (mock.checkOutage) throw Error("Checks temporarily unavailable");
      return mock.checks;
    },
  };
  let hub = new ReviewHub(path, mock);
  t.after(() => hub.close());
  const state = () => {
    const p = hub.state().project;
    assert(p);
    return p;
  };
  async function send(input: Record<string, unknown>) {
    await hub.dispatch(input);
    return state();
  }
  return {
    mock,
    state,
    send,
    run: (input: Record<string, unknown>) => hub.dispatch(input),
    connect: (name = repo, branch = "main") =>
      send({ action: "connect", repo: name, branch }),
    sync: () => send(action(state(), "sync")),
    restart: () => {
      hub.close();
      hub = new ReviewHub(path, mock);
    },
  };
}

test("connecting scans history and lists PRs, but requires explicit approval before reading pull files", async (t) => {
  const { mock, connect, sync, run } = setup(t);
  const p = await connect();
  assert.equal(p.candidates.length, 1);
  assert.equal(p.candidates[0].line, 4);
  assert.equal(p.pulls[0].number, 28);
  await assert.rejects(run(approval(p, { confirmed: false })));
  await assert.rejects(run(approval(p, { reviewer: " " })));
  await assert.rejects(
    run(approval(p, { rules: p.candidates[0].rules.slice(0, 1) })),
  );
  await assert.rejects(run({ ...approval(p), sha: fix }));
  await assert.rejects(run({ ...approval(p), id: "not in this scan" }));
  await assert.rejects(run(action(p, "installer")));
  const after = await sync();
  assert.deepEqual(after.decisions, []);
  assert.deepEqual(after.reports, []);
  assert.deepEqual(mock.reads, []);
  assert.equal(mock.poll, 0);
});

test("only one tab can approve a version. The approved base and fresh PR heads stay separately attributable", async (t) => {
  const { mock, connect, run, state, sync } = setup(t);
  const p = await connect();
  const request = approval(p);
  const [first, second] = await Promise.allSettled([
    run(request),
    run(request),
  ]);
  assert.equal(first.status, "fulfilled");
  assert.equal(second.status, "rejected");
  const active = state();
  const [decision] = active.decisions;
  assert.equal(decision.version, 1);
  assert(
    decision.policy.source.endsWith(
      "/blob/" + source.sha + "/" + source.path + "#L4",
    ),
  );
  assert.equal(active.reports.length, 1);
  const [blocked] = active.reports;
  assert.equal(blocked.approval, decision.id);
  assert.equal(blocked.assessment.verdict, "failed");
  assert.equal(blocked.observation?.shipmentCount, 2);
  assert.equal(blocked.digest, quiet.resultHash);
  assert.deepEqual(mock.reads, [[repo, pull.head, orderPath]]);
  await assert.rejects(run(action(p, "disconnect")));
  await assert.rejects(run(approval(active)));
  assert.equal(state().decisions.length, 1);
  const patch = await run(action(active, "installer"));
  assert("patch" in patch && patch.patch.includes(checkName(decision.id)));
  mock.pulls = [{ ...pull, head: fix }];
  const changed = await sync();
  assert.deepEqual(
    changed.reports.map((r) => r.assessment.verdict),
    ["passed", "failed"],
  );
  assert.deepEqual(changed.reports[1], blocked);
  assert.equal(changed.reports[0].digest, fixed.resultHash);
  assert.equal(changed.reports[0].observation?.shipmentCount, 1);
  assert.deepEqual((await sync()).reports, changed.reports);
  assert.equal(mock.reads.length, 2);
  assert.equal(mock.poll, 3);
});

test("wrong commit or policy check is ignored. Refreshing checks never replaces the business result", async (t) => {
  const { connect, send, mock, sync } = setup(t);
  const p = await send(approval(await connect()));
  const check: Check = {
    name: checkName(p.decisions[0].id),
    sha: pull.head,
    url: "https://github.com/example/orders/actions/runs/2",
    status: "completed",
    conclusion: "failure",
  };
  mock.checks = [
    { ...check, sha: fix, conclusion: "success" },
    { ...check, name: "Build", conclusion: "success" },
  ];
  assert.equal((await sync()).reports[0].check, undefined);
  mock.checks.push(check);
  const remote = await sync();
  assert.deepEqual(remote.reports[0].check, check);
  mock.checkOutage = true;
  const stale = await sync();
  assert(stale.error);
  assert.equal(stale.lastSync, remote.lastSync);
  const [missing] = stale.reports;
  assert(missing.checkError);
  assert.equal(missing.check, undefined);
  assert.deepEqual(missing.assessment, p.reports[0].assessment);
  mock.checkOutage = false;
  const restored = await sync();
  assert.equal(restored.error, undefined);
  assert.deepEqual(restored.reports[0].check, check);
  assert.equal(mock.reads.length, 1);
});

test("a restart preserves approvals and immutable evidence. Disconnect and switching project or branch isolate each ledger", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "df-pr-hub-"));
  const context = setup(t, join(dir, "reviews.sqlite"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const { connect, mock, restart, state, run, send } = context;
  const approved = await send(approval(await connect()));
  restart();
  assert.deepEqual(state(), approved);
  const disconnected = await run(action(approved, "disconnect"));
  assert("project" in disconnected && disconnected.project === null);
  restart();
  await assert.rejects(run(action(approved, "sync")));
  for (const other of [
    await connect("example/other"),
    await connect(repo, "release"),
  ]) {
    assert.deepEqual(other.decisions, []);
    assert.deepEqual(other.reports, []);
  }
  await assert.rejects(run(action(approved, "disconnect")));
  const restored = await connect();
  assert.deepEqual(restored.decisions, approved.decisions);
  assert.deepEqual(restored.reports, approved.reports);
  assert.equal(mock.reads.length, 1);
});

test("a new source revision pauses evaluation until a fresh approval binds the new source", async (t) => {
  const { mock, connect, run, send } = setup(t);
  const initial = await send(approval(await connect()));
  mock.sha = "5".repeat(40);
  mock.sources = [{ ...source, sha: mock.sha }];
  mock.pulls = [{ ...pull, base: mock.sha, head: fix }];
  const paused = await connect();
  assert(paused.error);
  assert.deepEqual(paused.reports, initial.reports);
  assert.equal(mock.reads.length, 1);
  await assert.rejects(
    run(approval(initial, { reviewer: "Another reviewer" })),
  );
  const approved = await send(approval(paused));
  assert.equal(approved.error, undefined);
  assert.equal(approved.decisions[0].version, 2);
  assert.equal(approved.decisions[0].source.sha, mock.sha);
  assert.equal(approved.reports[0].approval, approved.decisions[0].id);
  assert.deepEqual(approved.reports[1], initial.reports[0]);
  assert.equal(approved.reports[0].assessment.verdict, "passed");
});

test("conflicting statements need an explicit resolution, and missing or unknown handlers are incomplete", async (t) => {
  const { mock, connect, send, run, sync } = setup(t);
  mock.sources.push({
    path: "COMMIT_EDITMSG",
    sha: pull.base,
    text: "retry.status must equal 204",
  });
  mock.files.clear();
  const p = await connect();
  assert(p.candidates[0].conflict);
  await assert.rejects(run(approval(p)));
  assert.equal(mock.reads.length, 0);
  const approved = await send(approval(p, { resolved: true }));
  assert.equal(approved.reports[0].assessment.verdict, "incomplete");
  assert(approved.reports[0].reason);
  mock.pulls = [{ ...pull, head: fix }];
  mock.files.set(fix, "throw new Error('unexpected execution');");
  const changed = await sync();
  assert.equal(changed.reports[0].assessment.verdict, "incomplete");
  assert.deepEqual(changed.reports[0].assessment.results, []);
  assert.notEqual(changed.reports[0].digest, undefined);
});

test("a non-order ADR checks a JSON configuration file and does not turn absent or malformed evidence green", async (t) => {
  const { mock, connect, run, send, sync } = setup(t);
  mock.sources = [
    {
      path: "docs/adr/limits.md",
      sha: pull.base,
      text: "credits.held must not exceed 30.",
    },
  ];
  mock.files.set(pull.head, '{"credits":{"held":60}}');
  const p = await connect();
  await assert.rejects(
    run(approval(p, { target: { mode: "json", file: "../other.json" } })),
  );
  const file = "config/billing.json";
  const initial = await send(approval(p, { target: { mode: "json", file } }));
  assert.equal(initial.reports[0].assessment.verdict, "failed");
  assert.equal(initial.reports[0].assessment.results[0].actual, "60");
  assert.deepEqual(mock.reads, [[repo, pull.head, file]]);
  for (const [key, value, verdict] of [
    ["a", '{"credits":{"held":30}}', "passed"],
    ["b", "{}", "incomplete"],
    ["c", "{", "incomplete"],
    ["d", '{"credits":1,"credits":2}', "incomplete"],
  ]) {
    const head = key.repeat(40);
    mock.pulls = [{ ...pull, head }];
    mock.files.set(head, value);
    const [report] = (await sync()).reports;
    assert.equal(report.pull.head, head);
    assert.equal(report.assessment.verdict, verdict);
  }
});

test("approval with no open PR runs only when the next PR appears and tolerates temporary read failures", async (t) => {
  const { connect, mock, send, sync } = setup(t);
  mock.pulls = [];
  const approved = await send(approval(await connect()));
  assert.equal(approved.decisions.length, 1);
  assert.deepEqual(approved.reports, []);
  assert.deepEqual(mock.reads, []);
  mock.pulls = [pull];
  const read = mock.readText;
  mock.readText = async () => {
    throw Error("Temporary issue reading PR contents");
  };
  const outage = await sync();
  assert(outage.error);
  assert.deepEqual(outage.reports, []);
  mock.readText = read;
  const recovered = await sync();
  assert.equal(recovered.error, undefined);
  assert.equal(recovered.reports[0].assessment.verdict, "failed");
  mock.pulls = [];
  const closed = await sync();
  assert.deepEqual(closed.pulls, []);
  assert.deepEqual(closed.reports, recovered.reports);
  mock.pulls = [pull];
  assert.deepEqual((await sync()).reports, recovered.reports);
  assert.equal(mock.reads.length, 1);
});

test("a moving PR base refreshes its history once and removes a withdrawn source from evaluation", async (t) => {
  const { connect, mock, send, sync, run } = setup(t);
  const first = await send(approval(await connect()));
  await sync();
  assert.equal(mock.scans, 1);
  mock.sha = "5".repeat(40);
  mock.pulls = [{ ...pull, base: mock.sha }];
  const moved = await sync();
  assert.equal(mock.scans, 2);
  assert.equal(moved.error, undefined);
  assert.equal(moved.sha, mock.sha);
  assert.equal(moved.reports[0].pull.base, mock.sha);
  assert.equal(moved.reports[0].approval, first.decisions[0].id);
  assert.deepEqual(moved.reports[1], first.reports[0]);
  await assert.rejects(run(action(first, "disconnect")));
  mock.sources = [];
  mock.sha = "6".repeat(40);
  mock.pulls = [{ ...pull, base: mock.sha, head: fix }];
  const withdrawn = await sync();
  assert(withdrawn.error);
  assert.equal(withdrawn.sha, mock.sha);
  assert.equal(withdrawn.candidates.length, 0);
  assert.equal(withdrawn.lastSync, moved.lastSync);
  assert.deepEqual(withdrawn.reports, moved.reports);
  await assert.rejects(run(action(withdrawn, "installer")));
  assert((await sync()).error);
  assert.equal(mock.scans, 3);
  assert.equal(mock.reads.length, 2);
});

test("a new conflict pauses automatic checks and each explicit resolution is bound to its conflicting sources", async (t) => {
  const { connect, mock, send, sync, run } = setup(t);
  const start = await send(approval(await connect()));
  mock.sha = "7".repeat(40);
  mock.sources.push({
    path: "COMMIT_EDITMSG",
    sha: mock.sha,
    text: "retry.status must equal 204",
  });
  mock.pulls = [{ ...pull, base: mock.sha, head: fix }];
  const paused = await sync();
  assert(paused.error);
  assert(paused.candidates[0].conflict);
  assert.deepEqual(paused.reports, start.reports);
  await assert.rejects(run(approval(paused)));
  const approved = await send(approval(paused, { resolved: true }));
  assert.equal(approved.error, undefined);
  assert.equal(approved.decisions[0].version, 2);
  assert.equal(approved.reports[0].assessment.verdict, "passed");
  assert.equal((await connect()).error, undefined);
  mock.sha = "8".repeat(40);
  mock.sources[1] = {
    path: "COMMIT_EDITMSG",
    sha: mock.sha,
    text: "retry.status must equal 202",
  };
  mock.pulls = [{ ...pull, base: mock.sha, head: fix }];
  const different = await connect();
  assert(different.error);
  assert(different.candidates[0].conflict);
  assert.deepEqual(different.reports, approved.reports);
  assert.equal(mock.reads.length, 2);
});

test("base advancing during a scan defers the reading of candidate code until GitHub agrees on the revision", async (t) => {
  const { connect, mock, send, sync } = setup(t);
  const first = await send(approval(await connect()));
  mock.pulls = [{ ...pull, base: "a".repeat(40), head: fix }];
  mock.sha = "b".repeat(40);
  const raced = await sync();
  assert(raced.error);
  assert.equal(raced.sha, first.sha);
  assert.equal(raced.lastSync, first.lastSync);
  assert.deepEqual(raced.reports, first.reports);
  mock.pulls = [{ ...pull, base: mock.sha, head: fix }];
  const stable = await sync();
  assert.equal(stable.error, undefined);
  assert.equal(stable.reports[0].pull.base, mock.sha);
  assert.equal(mock.reads.length, 2);
});

test("returning to a prior policy with fresh approval creates a new version and independent report", async (t) => {
  const { connect, mock, send, run } = setup(t);
  const first = await send(approval(await connect()));
  const second = await send(approval(first, { reviewer: "Second reviewer" }));
  const third = await send(approval(second));
  assert.equal(new Set(third.decisions.map((v) => v.id)).size, 3);
  assert.deepEqual(third.decisions[0].policy, first.decisions[0].policy);
  assert.deepEqual(
    third.reports.map((r) => r.approval),
    third.decisions.map((v) => v.id),
  );
  assert.equal(mock.reads.length, 3);
  await assert.rejects(run(approval(third)));
});
