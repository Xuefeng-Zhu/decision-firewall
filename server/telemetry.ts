import * as Sentry from "@sentry/node";
import type { Observation, Variant } from "../shared/model.ts";

const route = "POST /orders/:id/confirm";
type Binding = { comparisonId: string; proposalHash: string };
type Recording = {
  variant: Variant;
  events: Sentry.Event[];
  deliveryFailed?: boolean;
  intake?: number[];
};
const recordings = new Map<string, Recording>();
let initialized = false;

// Whitelist the small subset of each SDK event needed for this synthetic replay.
// Never copy the envelope header, stack frames, HTTP request, local paths or user data.
export function projectEvent(
  event: Sentry.Event,
  variant: Variant,
): Sentry.Event {
  const trace = event.contexts?.trace;
  if (!trace) throw new Error("Missing Sentry trace");
  const { trace_id, span_id, op, status } = trace;
  const common: Sentry.Event = {
    event_id: event.event_id,
    timestamp: event.timestamp,
    environment: "development",
    platform: "node",
    tags: {
      variant,
      synthetic: true,
      ...(event.tags?.["df.comparison"] && event.tags?.["df.proposal"]
        ? {
            "df.comparison": event.tags["df.comparison"],
            "df.proposal": event.tags["df.proposal"],
          }
        : {}),
    },
    transaction: event.transaction,
    contexts: { trace: { trace_id, span_id, op, status } },
  };
  if (event.type === "transaction") {
    return {
      ...common,
      type: "transaction",
      start_timestamp: event.start_timestamp,
      spans: event.spans?.map(
        ({
          description,
          op,
          span_id,
          trace_id,
          parent_span_id,
          start_timestamp,
          timestamp,
          status,
        }) => ({
          description,
          op,
          span_id,
          trace_id,
          parent_span_id,
          start_timestamp,
          timestamp,
          status,
          data: {},
        }),
      ),
    };
  }
  return {
    ...common,
    level: "error",
    exception: {
      values: event.exception?.values?.map(({ type, value }) => ({
        type,
        value,
      })),
    },
  };
}

// The web server always initializes without arguments. The separate dev-only CLI
// can additionally forward these same projections through Sentry's HTTPS transport.
function initializeTelemetry(developmentDsn?: string) {
  if (Sentry.isInitialized())
    throw new Error("Telemetry is already initialized");
  Sentry.init({
    dsn: developmentDsn ?? "https://local@sentry.invalid/1",
    environment: "development",
    release: "decision-firewall@local",
    debug: false,
    defaultIntegrations: false,
    enableRuntimeChannelInjection: false,
    sendClientReports: false,
    spotlight: false,
    tracesSampleRate: 1,
    traceLifecycle: "static",
    transport(options) {
      const remote = developmentDsn
        ? Sentry.makeNodeTransport({ ...options, proxy: false })
        : null;
      return {
        async send([, items]) {
          for (const [{ type }, payload] of items) {
            if (type !== "event" && type !== "transaction") continue;
            const event = payload as Sentry.Event;
            const id = event.contexts?.trace?.trace_id;
            const recording = id && recordings.get(id);
            if (!recording || !event.event_id) continue;
            const safe = projectEvent(event, recording.variant);
            recording.events.push(safe);
            if (remote) {
              try {
                const { statusCode } = await remote.send([
                  {
                    event_id: event.event_id,
                    sent_at: new Date().toISOString(),
                  },
                  [[{ type }, safe]],
                ]);
                if (!statusCode || statusCode < 200 || statusCode >= 300)
                  recording.deliveryFailed = true;
                else (recording.intake ??= []).push(statusCode);
              } catch {
                recording.deliveryFailed = true;
              }
            }
          }
          return {};
        },
        async flush(timeout) {
          return remote ? remote.flush(timeout) : true;
        },
      };
    },
  });
  initialized = true;
}

export function developmentDsn(args: string[], dsn: string | undefined) {
  const target = dsn?.match(
    /^https:\/\/[a-f0-9]{32}@o[0-9]+\.ingest\.(?:(?:us|de)\.)?sentry\.io\/([1-9][0-9]*)$/,
  );
  if (
    !target ||
    args.length !== 2 ||
    args[0] !== "--send-synthetic" ||
    args[1] !== `--project=${target[1]}`
  ) {
    throw new Error(
      "Explicit development DSN and matching --send-synthetic --project=<id> required",
    );
  }
  return target[0];
}

export function initializeDevelopmentDelivery(
  args = process.argv.slice(2),
  dsn = process.env.DECISION_FIREWALL_SENTRY_DEV_DSN,
) {
  initializeTelemetry(developmentDsn(args, dsn));
}

// Read all synchronous retry boundaries on one monotonic timebase. SDKs
// can otherwise derive an independent wall-clock origin for each short span.
function timestamp(): [number, number] {
  const ms = performance.timeOrigin + performance.now();
  const seconds = Math.floor(ms / 1000);
  return [seconds, Math.floor((ms - seconds * 1000) * 1e6)];
}

function timed<T>(
  options: { name: string; op: string; parentSpan?: null },
  run: (span: Sentry.Span) => T,
): T {
  return Sentry.startSpanManual(
    { ...options, startTime: timestamp() },
    (span) => {
      try {
        return run(span);
      } catch (error) {
        span.setStatus({ code: 2, message: "internal_error" });
        throw error;
      } finally {
        span.end(timestamp());
      }
    },
  );
}

export function step<T>(name: string, execute: () => T): T {
  if (!initialized || !Sentry.getActiveSpan()) return execute();
  return timed({ name, op: "order.confirm" }, (span) => {
    const value = execute();
    span.setStatus({ code: 1 });
    return value;
  });
}

function extractTrace(
  id: string,
  events: Sentry.Event[],
  binding?: Binding,
): Observation["trace"] {
  const tx = events.find((e) => e.type === "transaction");
  const start = tx?.start_timestamp;
  if (!tx?.transaction || !start || !tx.timestamp || !tx.spans?.length) {
    throw new Error("Sentry did not deliver a complete retry transaction");
  }
  // Require the SDK to deliver the same correlation fields on every envelope.
  // Read back the transaction identifiers rather than deriving them from the input.
  const tags = tx.tags;
  if (
    binding &&
    (!tx.event_id ||
      !tx.contexts?.trace?.span_id ||
      events.some(
        (e) =>
          e.tags?.["df.comparison"] !== binding.comparisonId ||
          e.tags?.["df.proposal"] !== binding.proposalHash,
      ))
  ) {
    throw new Error("Sentry did not preserve the replay binding.");
  }
  const spans: Observation["trace"]["spans"] = tx.spans.map((span) => {
    if (!span.description || !span.timestamp || span.trace_id !== id)
      throw new Error("Incomplete Sentry span");
    return {
      name: span.description,
      startMs: (span.start_timestamp - start) * 1000,
      durationMs: (span.timestamp - span.start_timestamp) * 1000,
      status: span.status === "ok" ? "ok" : "error",
    };
  });
  const errors = events
    .filter((e) => !e.type)
    .map((error) => {
      const detail = error.exception?.values?.[0];
      if (
        !error.event_id ||
        !detail?.type ||
        !detail.value ||
        error.contexts?.trace?.trace_id !== id
      ) {
        throw new Error("Incomplete Sentry incident");
      }
      return {
        eventId: error.event_id,
        type: detail.type,
        message: detail.value,
        traceId: id,
      };
    });
  return {
    id,
    ...(binding
      ? {
          correlation: {
            comparisonId: String(tags!["df.comparison"]),
            proposalHash: String(tags!["df.proposal"]),
            transactionId: tx.event_id!,
            rootSpanId: tx.contexts!.trace!.span_id!,
          },
        }
      : {}),
    startedAt: new Date(start * 1000).toISOString(),
    transaction: tx.transaction,
    durationMs: (tx.timestamp - start) * 1000,
    spans,
    errors,
  };
}

export async function captureRetry(
  variant: Variant,
  retry: () => Response,
  binding?: Binding,
) {
  if (!initialized) initializeTelemetry();
  const recording: Recording = { variant, events: [] };
  let id = "";
  try {
    const response = Sentry.withIsolationScope((scope) => {
      if (binding)
        scope.setTags({
          "df.comparison": binding.comparisonId,
          "df.proposal": binding.proposalHash,
          variant,
        });
      return Sentry.startNewTrace(() =>
        timed({ name: route, op: "http.server", parentSpan: null }, (span) => {
          Sentry.getCurrentScope().setTransactionName(route);
          id = span.spanContext().traceId;
          recordings.set(id, recording);
          const result = retry();
          Sentry.setHttpStatus(span, result.status);
          return result;
        }),
      );
    });
    if (!(await Sentry.flush(5000)))
      throw new Error("Timed out collecting Sentry evidence");
    if (recording.deliveryFailed)
      throw new Error("Sentry development delivery failed");
    const trace = extractTrace(id, recording.events, binding);
    if (recording.intake && trace.correlation) {
      if (recording.intake.length !== 1 + trace.errors.length)
        throw new Error("Incomplete intake responses.");
      trace.correlation.intake = recording.intake;
    }
    if (!response.ok && !trace.errors.length)
      throw new Error("Missing Sentry exception for failed retry");
    return { response, trace };
  } finally {
    recordings.delete(id);
  }
}
