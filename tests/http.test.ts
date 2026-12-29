import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempDisposableSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createApp } from "../server/http.ts";
import { sqliteStore } from "../server/sqlite.ts";
import type { Decision, Workspace } from "../shared/model.ts";
import { assertHistory } from "../shared/verify.ts";

function api(base: string) {
  async function request(path: string, body?: unknown) {
    return fetch(
      base + "/api/" + path,
      body === undefined
        ? {}
        : {
            method: "POST",
            headers: { "Content-Type": "application/json", Origin: base },
            body: JSON.stringify(body),
          },
    );
  }
  async function read<T = Workspace>(
    path: string,
    status: number,
    body?: unknown,
  ) {
    const response = await request(path, body);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.status, status, path);
    return (await response.json()) as T;
  }
  return { base, request, read, workspace: () => read("workspace", 200) };
}

async function withServer<T>(
  run: (client: ReturnType<typeof api>) => Promise<T>,
  file = ":memory:",
) {
  const store = sqliteStore(file);
  const server = createApp(store, "SQLite");
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert(address && typeof address === "object");
    return await run(api("http://127.0.0.1:" + address.port));
  } finally {
    if (server.listening) await server[Symbol.asyncDispose]();
    store.close();
  }
}

const approve = {
  head: null,
  confirmed: true,
  reviewer: "Demo QA",
  note: "Retry after a lost response.",
};
const checkpoint = {
  checkpoint_id: "e1a200abcdef",
  session_count: 1,
  sessions: [
    {
      index: 0,
      created_at: "2026-12-28T19:45:00Z",
      summary: {
        intent: "Recover the original receipt",
        outcome: "Repeat confirmation must not ship the order again.",
      },
    },
  ],
};

test("HTTP rejects malformed, oversized and unsupported requests before writing", () =>
  withServer(async ({ base, read, workspace }) => {
    for (const [body, contentType, status] of [
      ["{", "application/json", 400],
      ["[]", "application/json", 400],
      ["{}", "text/plain", 415],
      [
        JSON.stringify({ checkpoint: "x".repeat(70001) }),
        "application/json",
        413,
      ],
    ] as const) {
      const response = await fetch(base + "/api/approve", {
        method: "POST",
        headers: { "Content-Type": contentType },
        body,
      });
      assert.equal(response.status, status);
      assert.match((await response.json()).error, /.+/);
    }
    await read("unknown", 404, {});
    await read("approve", 400, { ...approve, expectations: { shipments: 2 } });
    await read("approve", 400, { ...approve, confirmed: false });
    await read("approve", 400, { ...approve, reviewer: "  " });
    await read("approve", 400, { ...approve, note: "x".repeat(241) });
    await read("replay", 409, { head: null });
    const state = await workspace();
    assert.deepEqual(state.contracts, []);
    assert.deepEqual(state.runs, []);
  }));

test("HTTP previews sanitized Entire context and revalidates before approval", () =>
  withServer(async ({ read, workspace }) => {
    const partial = { ...checkpoint, partial: true };
    await read("import", 400, { checkpoint: partial });
    await read("approve", 400, { ...approve, checkpoint: partial });
    const imported = {
      ...checkpoint,
      reviewer: "Ignored",
      expectations: { shipments: 2 },
    };
    const preview = await read<Decision>("import", 200, {
      checkpoint: imported,
    });
    assert.equal(preview.source, "entire");
    assert.equal(preview.title, checkpoint.sessions[0].summary.intent);
    assert.equal("expectations" in preview, false);
    assert.equal((await workspace()).contracts.length, 0);
    const state = await read("approve", 201, {
      ...approve,
      checkpoint: imported,
    });
    const [approved] = state.contracts;
    assert.deepEqual(approved.decision, preview);
    assert.equal(approved.reviewer, approve.reviewer);
    assert.equal(approved.expectations.shipments, 1);
    await assertHistory(state);
  }));

test("competing approvals against the same head append exactly one version", () =>
  withServer(async ({ request, read, workspace }) => {
    const responses = await Promise.all([
      request("approve", approve),
      request("approve", approve),
    ]);
    assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409]);
    await Promise.all(responses.map((r) => r.json()));
    await read("approve", 409, approve);
    const state = await workspace();
    assert.equal(state.contracts.length, 1);
    assert.equal(state.contracts[0].version, 1);
    assert.deepEqual(state.contracts[0].decision, state.sample);
  }));

test("replay isolates order state and persists independent evidence across SQLite restarts", async () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), "decision-firewall-test-"));
  const file = join(dir.path, "workspace.sqlite");
  const saved = await withServer(async ({ workspace, read }) => {
    const initial = await workspace();
    assert.equal(initial.engine, "SQLite");
    assert.equal(initial.incident.trace.errors[0].type, "DuplicateOrderError");
    assert.deepEqual(await workspace(), initial);
    const approved = await read("approve", 201, approve);
    const head = approved.contracts[0].hash;
    await read("replay", 400, { head, results: [] });
    const first = await read("replay", 201, { head });
    const repeated = await read("replay", 201, { head });
    assert.equal(repeated.runs.length, 2);
    assert.deepEqual(repeated.runs[0], first.runs[0]);
    assert.notEqual(repeated.runs[0].id, repeated.runs[1].id);
    for (const run of repeated.runs) {
      assert.equal(run.contractHash, head);
      assert.deepEqual(
        run.results.map(({ observation: o, verdict }) => [
          o.variant,
          o.retry.status,
          o.trace.errors.length,
          o.shipments.length,
          verdict,
        ]),
        [
          ["broken", 500, 1, 1, "failed"],
          ["quiet", 200, 0, 2, "failed"],
          ["fixed", 200, 0, 1, "verified"],
        ],
      );
    }
    assert.deepEqual(
      repeated.incident,
      repeated.runs[1].results[0].observation,
    );
    await assertHistory(repeated);
    return repeated;
  }, file);
  await withServer(async ({ workspace, read }) => {
    assert.deepEqual(await workspace(), saved);
    const oldHash = saved.contracts[0].hash;
    const current = await read("approve", 201, {
      ...approve,
      head: oldHash,
      checkpoint,
    });
    assert.equal(current.contracts[1].previous, oldHash);
    assert.deepEqual(current.contracts[0], saved.contracts[0]);
    await read("approve", 409, { ...approve, head: oldHash });
    await read("replay", 409, { head: oldHash });
    assert.deepEqual((await workspace()).runs, saved.runs);
    const replay = await read("replay", 201, {
      head: current.contracts[1].hash,
    });
    assert.equal(replay.runs[2].contractHash, current.contracts[1].hash);
    await assertHistory(replay);
  }, file);
});

test("only the exact verified decision can bind a replay to the historical edit", () =>
  withServer(async ({ read, workspace }) => {
    const state = await workspace();
    const verifiedCommit = state.linked.proof!.commit;
    await read("approve", 400, { ...approve, verifiedCommit: "0".repeat(40) });
    await read("approve", 400, { ...approve, verifiedCommit, checkpoint });
    await read("approve", 400, { ...approve, verifiedCommit, useSample: true });
    const future = structuredClone(checkpoint);
    future.sessions[0].created_at = "2099-01-01T00:00:00Z";
    await read("approve", 400, { ...approve, checkpoint: future });
    const approved = await read("approve", 201, { ...approve, verifiedCommit });
    assert.deepEqual(approved.contracts[0].decision, state.linked);
    const reviewed = await read("replay", 201, {
      head: approved.contracts[0].hash,
    });
    const run = reviewed.runs[0];
    assert.deepEqual(
      run.results.map((r) => r.verdict),
      ["failed", "failed", "verified"],
    );
    for (const { observation: o } of run.results) {
      assert.equal(o.proposal!.baseHash, state.linked.proof!.editBlobSha256);
      assert.equal(o.trace.correlation!.comparisonId, run.id);
      assert.equal(o.trace.correlation!.proposalHash, o.proposal!.hash);
    }
    await assertHistory(reviewed);
    const { digest } = await import("../shared/hash.ts");
    for (const change of [
      (r: typeof run) =>
        (r.results[1].observation.trace.correlation!.comparisonId =
          crypto.randomUUID()),
      (r: typeof run) =>
        (r.results[2].observation.trace.correlation!.rootSpanId = "0".repeat(
          16,
        )),
      (r: typeof run) =>
        (r.results[2].observation.trace.correlation!.transactionId =
          r.results[0].observation.trace.correlation!.transactionId),
      (r: typeof run) => (r.results[1].observation.proposal!.diff = ""),
      (r: typeof run) =>
        (r.results[1].observation.trace.transaction = "wrong route"),
      (r: typeof run) => (r.results[0].observation.trace.spans = []),
      (r: typeof run) => (r.performedAt = "2000-01-01T00:00:00Z"),
    ]) {
      const changed = structuredClone(run);
      change(changed);
      const { hash, ...body } = changed;
      await assert.rejects(
        assertHistory({
          contracts: reviewed.contracts,
          runs: [{ ...body, hash: await digest(body) }],
        }),
        /transaction|proposal|predates/i,
      );
    }
    const { readCommentary } = await import("../server/history.ts");
    assert.equal(readCommentary(state.linked), state.commentary);
    state.linked.proof!.transcriptSha256 = "0".repeat(64);
    assert.throws(() => readCommentary(state.linked), /transcript/i);
  }));

test("manual lab accepts only known task and two indexes and leaves the approved order ledger untouched", () =>
  withServer(async ({ read, workspace }) => {
    const rows = await read<unknown[]>("repairs", 200);
    assert.equal(rows.length, 3);
    for (const data of [
      { task: "ride", picks: [0] },
      { task: "ride", picks: [0, 3] },
      { task: "posters", picks: ["1", 1] },
      { task: "league", picks: [0, 0], source: "disallowed" },
      { task: "unknown", picks: [0, 1] },
    ])
      await read("repair", 400, data);
    const result = await read<{ passed: boolean; checks: unknown[] }>(
      "repair",
      200,
      { task: "ride", picks: [2, 1] },
    );
    assert.equal(result.passed, true);
    assert.equal(result.checks.length, 4);
    const state = await workspace();
    assert.deepEqual([state.runs, state.contracts], [[], []]);
  }));

test("the local player can request and seek within the bundled film", () =>
  withServer(async ({ base }) => {
    const clip = (range: string) =>
      fetch(base + "/demo.mp4", { headers: { range } });
    const start = await clip("bytes=0-11");
    assert.equal(start.status, 206);
    assert.equal(start.headers.get("content-type"), "video/mp4");
    assert.match(start.headers.get("content-range") ?? "", /^bytes 0-11\/\d+$/);
    const prefix = Buffer.from(await start.arrayBuffer());
    assert.equal(prefix.length, 12);
    assert.equal(prefix.toString("ascii", 4, 8), "ftyp");
    const part = await clip("bytes=4-7");
    assert.equal(await part.text(), "ftyp");
    assert.equal((await clip("bytes=20-10")).status, 416);
  }));
