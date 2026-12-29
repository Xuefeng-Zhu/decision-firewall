import * as Sentry from "@sentry/browser";
import type { Observation, Proposal } from "../shared/model";
import { timestamp } from "../shared/span-time";
import { intact } from "../shared/hash";
import { proposalHashes } from "../shared/verify";
import * as handlers from "./handlers/index.mjs";

const route = "POST /orders/:id/confirm";
class DuplicateOrderError extends Error {
  override name = "DuplicateOrderError";
}

// This adapter supports just the two statements used by the pinned handlers.
// The browser stores real inserts in a fresh array, while Node uses SQLite.
function shipmentLedger() {
  const rows: { orderId: string; token: string; receipt: string }[] = [];
  return {
    prepare(sql: string) {
      return {
        get(orderId: string, token: string) {
          if (
            sql !==
            "SELECT receipt FROM shipments WHERE order_id = ? AND token = ? ORDER BY id LIMIT 1"
          )
            throw new Error("Unknown shipment lookup.");
          return rows.find((s) => s.orderId === orderId && s.token === token);
        },
        run(orderId: string, token: string, receipt: string) {
          if (
            sql !==
            "INSERT INTO shipments (order_id, token, receipt) VALUES (?, ?, ?)"
          )
            throw new Error("Unknown shipment write.");
          rows.push({ orderId, token, receipt });
        },
      };
    },
    shipments: () =>
      rows.map(({ orderId }, i) => ({
        id: "SHP-" + String(i + 1).padStart(3, "0"),
        orderId,
      })),
  };
}

let inbox: Sentry.Event[] | undefined;
let initialized = false;
function initialize() {
  if (initialized) return;
  if (Sentry.isInitialized()) throw new Error("Unexpected Sentry client.");
  const client = Sentry.init({
    dsn: "https://local@sentry.invalid/1",
    environment: "browser-demo",
    defaultIntegrations: false,
    sendClientReports: false,
    traceLifecycle: "static",
    tracesSampleRate: 1,
    transport: () => ({
      async send([, items]) {
        for (const [{ type }, payload] of items)
          if (type === "event" || type === "transaction")
            inbox?.push(payload as Sentry.Event);
        return {};
      },
      async flush() {
        return true;
      },
    }),
  });
  if (!client) throw new Error("Browser telemetry unavailable.");
  initialized = true;
}

// Project only the synthetic transaction and exception fields from the SDK.
function project(
  events: Sentry.Event[],
  comparisonId: string,
  proposalHash: string,
): Observation["trace"] {
  const tx = events.find((event) => event.type === "transaction");
  const start = tx?.start_timestamp;
  const root = tx?.contexts?.trace;
  const id = root?.trace_id;
  if (
    !id ||
    !root.span_id ||
    !tx?.event_id ||
    !tx.timestamp ||
    !start ||
    tx.transaction !== route ||
    !tx.spans?.length ||
    events.some(
      (e) =>
        e.contexts?.trace?.trace_id !== id ||
        e.tags?.["df.comparison"] !== comparisonId ||
        e.tags?.["df.proposal"] !== proposalHash,
    )
  )
    throw new Error("Incomplete browser trace or mismatched patch.");
  return {
    id,
    transaction: tx.transaction,
    startedAt: new Date(start * 1000).toISOString(),
    durationMs: (tx.timestamp - start) * 1000,
    correlation: {
      comparisonId,
      proposalHash,
      transactionId: tx.event_id,
      rootSpanId: root.span_id,
    },
    spans: tx.spans.map((span) => {
      if (span.trace_id !== id || !span.description || !span.timestamp)
        throw new Error("Invalid retry span.");
      return {
        name: span.description,
        startMs: (span.start_timestamp - start) * 1000,
        durationMs: (span.timestamp - span.start_timestamp) * 1000,
        status: span.status === "ok" ? "ok" : "error",
      };
    }),
    errors: events
      .filter((e) => !e.type)
      .map((event) => {
        const error = event.exception?.values?.[0];
        if (!event.event_id || !error?.type || !error.value)
          throw new Error("Incomplete retry exception.");
        return {
          traceId: id,
          eventId: event.event_id,
          type: error.type,
          message: error.value,
        };
      }),
  };
}

async function read(response: Response): Promise<Observation["retry"]> {
  const { receipt } = await response.json();
  return { status: response.status, receipt: receipt ?? null };
}

function step<T>(name: string, action: () => T): T {
  return Sentry.startSpanManual(
    { name, op: "order.confirm", startTime: timestamp() },
    (child) => {
      try {
        const result = action();
        child.setStatus({ code: 1 });
        return result;
      } catch (error) {
        child.setStatus({ code: 2, message: "internal_error" });
        throw error;
      } finally {
        child.end(timestamp());
      }
    },
  );
}

async function replay(
  proposal: Proposal,
  comparisonId: string,
): Promise<Observation> {
  const { variant, hash } = proposal;
  if (hash !== proposalHashes[variant] || !(await intact(proposal)))
    throw new Error("Unrecognized patch.");
  initialize();
  const db = shipmentLedger();
  const orderId = "ORD-1042";
  const request = new Request(
    "https://orders.invalid/orders/" + orderId + "/confirm",
    {
      method: "POST",
      headers: { "Idempotency-Key": "confirm-1042" },
    },
  );
  const dispatch = (step: <T>(name: string, action: () => T) => T) =>
    handlers[variant](db, request.clone(), { step, DuplicateOrderError });
  const first = await read(dispatch((_, action) => action()));
  inbox = [];
  try {
    const retry = await Sentry.withScope((scope) => {
      scope.setTags({
        "df.comparison": comparisonId,
        "df.proposal": hash,
        variant,
      });
      return Sentry.startNewTrace(() =>
        Sentry.startSpanManual(
          {
            name: route,
            op: "http.server",
            parentSpan: null,
            startTime: timestamp(),
          },
          async (span) => {
            try {
              let response: Response;
              try {
                response = dispatch(step);
              } catch (error) {
                if (!(error instanceof DuplicateOrderError)) throw error;
                Sentry.captureException(error);
                response = Response.json(
                  { error: error.name },
                  { status: 500 },
                );
              }
              Sentry.setHttpStatus(span, response.status);
              // Deliver on a separate browser task. Timing includes this scheduling.
              await new Promise((resolve) => setTimeout(resolve, 2));
              return await read(response);
            } finally {
              span.end(timestamp());
            }
          },
        ),
      );
    });
    if (!(await Sentry.flush(5000)))
      throw new Error("Browser trace timed out.");
    const trace = project(inbox, comparisonId, hash);
    if (retry.status === 500 && !trace.errors.length)
      throw new Error("Missing incident.");
    return {
      variant,
      proposal,
      orderId,
      first,
      retry,
      shipments: db.shipments(),
      trace,
    };
  } finally {
    inbox = undefined;
  }
}

// Browser scopes share one JavaScript context. Serialize concurrent UI requests.
let ready = Promise.resolve();
export function observe(
  proposal: Proposal,
  comparisonId: string,
): Promise<Observation> {
  const result = ready.then(() => replay(proposal, comparisonId));
  ready = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}
