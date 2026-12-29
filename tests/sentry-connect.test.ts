import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { serveConnector, verifiedContract } from "../scripts/sentry-connect.ts";
import { receipt } from "../server/replay.ts";
import type { History } from "../shared/model.ts";

test("one-time Sentry form requires the exact approval, origin, project, organization and quota", async () => {
  const history: History = JSON.parse(
    readFileSync("docs/v4/film/evidence.json", "utf8"),
  );
  const contract = await verifiedContract();
  const dsn = "https://" + "a".repeat(32) + "@o110.ingest.us.sentry.io/123";
  const barrier = () => {
    let resolve!: () => void;
    const promise = new Promise<void>((done) => {
      resolve = done;
    });
    return { promise, resolve };
  };
  const send = barrier(),
    started = barrier();
  let calls = 0;
  const { server, origin } = await serveConnector(
    "123",
    contract,
    async (supplied) => {
      assert.equal(supplied, dsn);
      calls++;
      started.resolve();
      await send.promise;
      return receipt(history.runs[0]);
    },
  );
  try {
    const page = await fetch(origin);
    const html = await page.text();
    assert.equal(page.headers.get("cache-control"), "no-store");
    assert.match(html, /Send once to Sentry/);
    assert(!html.includes(dsn));
    const nonce = html.match(/nonce="([a-f0-9]+)"/)?.[1];
    assert(nonce);
    const body = {
      project: "123",
      org: "110",
      dsn,
      contract: contract.hash,
      nonce,
      approved: true,
      target: true,
      quota: true,
    };
    const submit = (changes: object = {}, source = origin) =>
      fetch(origin + "/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: source },
        body: JSON.stringify({ ...body, ...changes }),
      });
    assert.equal((await submit({}, "https://example.invalid")).status, 403);
    for (const change of [
      { project: "124" },
      { org: "112" },
      { dsn: dsn + "0" },
      { contract: "other" },
      { nonce: "invalid" },
      { approved: false },
      { target: false },
      { quota: false },
    ]) {
      const response = await submit(change);
      assert.equal(response.status, 400);
      assert(!(await response.text()).includes(dsn));
    }
    assert.equal(calls, 0);
    const pending = submit();
    await started.promise;
    assert.equal((await submit()).status, 409);
    send.resolve();
    const result = await pending;
    assert.equal(result.status, 200);
    const output = await result.text();
    assert(!output.includes(dsn));
    assert.equal(JSON.parse(output).receipt.digest, history.runs[0].hash);
    assert.equal(calls, 1);
  } finally {
    send.resolve();
    server.close();
    server.closeAllConnections();
  }
});
