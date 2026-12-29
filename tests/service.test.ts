import assert from "node:assert/strict";
import { Socket } from "node:net";
import test from "node:test";
import * as Sentry from "@sentry/node";
import { observe } from "../server/service.ts";
import {
  captureRetry,
  developmentDsn,
  projectEvent,
  step,
} from "../server/telemetry.ts";

test("retry produces a linked Sentry incident and transaction without making a network request", async (t) => {
  const connect = t.mock.method(Socket.prototype, "connect", () => {
    throw new Error("Unexpected network connection during the replay");
  });
  const result = await observe("broken");
  assert.equal(connect.mock.callCount(), 0);
  assert.equal(Sentry.getClient()?.getDsn()?.host, "sentry.invalid");
  assert.deepEqual(result.first, { status: 200, receipt: "RCPT-1042" });
  assert.deepEqual(result.retry, { status: 500, receipt: null });
  assert.deepEqual(result.shipments, [{ id: "SHP-001", orderId: "ORD-1042" }]);
  const { trace } = result;
  assert.equal(trace.transaction, "POST /orders/:id/confirm");
  assert.match(trace.id, /^[0-9a-f]{32}$/);
  assert.equal(trace.errors.length, 1);
  assert.equal(trace.errors[0]!.type, "DuplicateOrderError");
  assert.match(trace.errors[0]!.eventId, /^[0-9a-f]{32}$/);
  assert.equal(trace.errors[0]!.traceId, trace.id);
  assert.deepEqual(
    trace.spans.map((s) => [s.name, s.status]),
    [
      ["order.lookup", "ok"],
      ["receipt.conflict", "error"],
    ],
  );
  for (const span of trace.spans) {
    assert.ok(span.startMs >= 0 && span.durationMs >= 0);
    assert.ok(span.startMs + span.durationMs <= trace.durationMs + 0.001);
  }
});

test("quiet retry removes the error but commits an additional row and issues another receipt", async () => {
  const result = await observe("quiet");
  assert.equal(result.trace.errors.length, 0);
  assert.equal(result.retry.status, 200);
  assert.notEqual(result.first.receipt, result.retry.receipt);
  assert.deepEqual(result.shipments, [
    { id: "SHP-001", orderId: "ORD-1042" },
    { id: "SHP-002", orderId: "ORD-1042" },
  ]);
  assert.deepEqual(
    result.trace.spans.map((s) => s.name),
    ["order.lookup", "shipment.create", "receipt.issue"],
  );
});

test("fixed retry rereads the original receipt and leaves one committed shipment", async () => {
  const result = await observe("fixed");
  assert.deepEqual(result.retry, { status: 200, receipt: "RCPT-1042" });
  assert.deepEqual(result.first, result.retry);
  assert.equal(result.trace.errors.length, 0);
  assert.deepEqual(result.shipments, [{ id: "SHP-001", orderId: "ORD-1042" }]);
  assert.deepEqual(
    result.trace.spans.map((s) => [s.name, s.status]),
    [
      ["order.lookup", "ok"],
      ["receipt.reuse", "ok"],
    ],
  );
});

test("concurrent replays isolate SQLite rows, Sentry trace IDs and exceptions", async () => {
  const variants = ["fixed", "broken", "quiet"] as const;
  const runs = await Promise.all(
    Array.from({ length: 18 }, (_, n) => observe(variants[n % 3]!)),
  );
  assert.equal(new Set(runs.map((run) => run.trace.id)).size, runs.length);
  for (const run of runs) {
    assert.equal(run.trace.errors.length, run.variant === "broken" ? 1 : 0);
    assert.equal(run.shipments.length, run.variant === "quiet" ? 2 : 1);
  }
});

test("incomplete instrumentation stops the replay instead of inferring an error-free trace", async () => {
  await assert.rejects(
    captureRetry("fixed", () => Response.json({})),
    /complete retry transaction/,
  );
  await assert.rejects(
    captureRetry("broken", () =>
      step("order.lookup", () => Response.json({}, { status: 500 })),
    ),
    /Missing Sentry exception/,
  );
});

test("Sentry event projection discards request, user, headers, host, stack and local paths", () => {
  const marker = "do-not-copy";
  const event: Sentry.Event = {
    user: { id: marker },
    request: { headers: { authorization: marker } },
    server_name: marker,
    extra: { private: marker },
    tags: { private: marker },
    contexts: {
      trace: { trace_id: "abc", span_id: "def", data: { private: marker } },
    },
    exception: {
      values: [
        {
          type: "DuplicateOrderError",
          value: "Order ORD-1042 was already confirmed",
          stacktrace: { frames: [{ filename: marker }] },
        },
      ],
    },
  };
  const projected = projectEvent(event, "broken");
  assert.equal(projected.exception?.values?.[0]?.type, "DuplicateOrderError");
  assert.doesNotMatch(JSON.stringify(projected), /do-not-copy/);
  const tx = projectEvent(
    {
      ...event,
      type: "transaction",
      spans: [
        {
          description: "order.lookup",
          data: { private: marker },
          status: "ok",
          trace_id: "abc",
          span_id: "xyz",
          start_timestamp: 1,
          timestamp: 2,
        },
      ],
    },
    "quiet",
  );
  assert.equal(tx.spans?.[0]?.description, "order.lookup");
  assert.doesNotMatch(JSON.stringify(tx), /do-not-copy/);
});

test("development delivery requires both explicit arguments and a matching hosted project DSN", () => {
  const target = `https://${"0".repeat(32)}@o0.ingest.us.sentry.io/123`;
  const args = ["--send-synthetic", "--project=123"];
  assert.equal(developmentDsn(args, target), target);
  for (const invalid of [
    undefined,
    "",
    "not-a-dsn",
    target + "?foo",
    target.replace("sentry.io", "example.invalid"),
    target.replace("https", "http"),
    target.replace("/123", "/456"),
  ]) {
    assert.throws(() => developmentDsn(args, invalid), /Explicit/);
  }
  assert.throws(() => developmentDsn([], target), /Explicit/);
  assert.throws(() => developmentDsn(["--send-synthetic"], target), /Explicit/);
  assert.throws(() => developmentDsn(["--project=123"], target), /Explicit/);
});

test("fast synchronous child spans stay inside the measured retry interval", async () => {
  for (let i = 0; i < 150; i++) {
    const { trace } = await captureRetry("fixed", () => {
      step("order.lookup", () => 1);
      return step("receipt.reuse", () =>
        Response.json({ receipt: "RCPT-1042" }),
      );
    });
    const [first, second] = trace.spans;
    assert.ok(first.startMs >= 0 && first.durationMs >= 0);
    assert.ok(first.startMs + first.durationMs <= second.startMs);
    assert.ok(
      second.durationMs >= 0 &&
        second.startMs + second.durationMs <= trace.durationMs,
    );
  }
});
