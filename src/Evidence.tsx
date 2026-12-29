import { corroboratesRetry, expectations } from "../shared/verify";
import { useState } from "react";
import {
  Activity,
  CircleAlert,
  ChevronDown,
  ListChecks,
  Package,
  Check,
  X,
  CircleCheck,
  SquareArrowOutUpRight,
  Workflow,
  GitCommitHorizontal,
  LockKeyhole,
  ScrollText,
} from "lucide-react";
import type { Contract, Decision, Observation, Result } from "../shared/model";
import { label, Outcome, provenance, short, stamp } from "./ui";

export function PolicyList() {
  return (
    <ul className="policy-list">
      <li>
        <Check />
        Retry returns HTTP 200
      </li>
      <li>
        <Check />
        Receipt ID stays the same
      </li>
      <li>
        <Check />
        Exactly one shipment is stored
      </li>
      <li>
        <Activity />
        <span>
          Clean trace · <code>order.lookup</code> → <code>receipt.reuse</code>
        </span>
      </li>
    </ul>
  );
}

export function Policy({
  decision,
  contract,
  review,
}: {
  decision: Decision;
  contract?: Contract;
  review: () => void;
}) {
  return (
    <aside className="card policy">
      <div className="card-head">
        <h2>
          <ScrollText />
          Acceptance contract
        </h2>
        <span className={contract ? "locked" : "meta"}>
          {contract ? (
            <>
              <LockKeyhole />v{contract.version}
            </>
          ) : (
            "Draft"
          )}
        </span>
      </div>
      <div className="inset">
        <button className="checkpoint" onClick={review}>
          <span>
            <GitCommitHorizontal />
            {provenance(decision)} · <code>{short(decision.checkpoint)}</code>
          </span>
          <strong>{decision.title}</strong>
          <SquareArrowOutUpRight />
        </button>
        <PolicyList />
        {contract ? (
          <div className="approved">
            <CircleCheck />
            Approved by {contract.reviewer}
          </div>
        ) : (
          <p className="help">
            Review the decision and approve these checks to enable replay.
          </p>
        )}
      </div>
    </aside>
  );
}

function duration(ms: number) {
  return ms < 1 ? Math.round(ms * 1000) + " μs" : ms.toFixed(2) + " ms";
}

function Waterfall({ observation: o }: { observation: Observation }) {
  const { trace } = o;
  const error = trace.errors[0];
  const width = Math.max(trace.durationMs, 0.001);
  return (
    <div className="waterfall">
      <div className="trace-top">
        <b>{label[o.variant]}</b>
        <span className="mono">{short(trace.id)}</span>
        <span>HTTP {o.retry.status}</span>
      </div>
      {[
        {
          name: "orders.confirm",
          startMs: 0,
          durationMs: trace.durationMs,
          status: error ? "error" : "ok",
        },
        ...trace.spans,
      ].map((span, i) => (
        <div key={i} className={"span-row " + span.status}>
          <code>
            {i > 0 && <span aria-hidden="true">└ </span>}
            {span.name}
          </code>
          <div className="track">
            <div
              style={{
                left: (100 * span.startMs) / width + "%",
                width: (100 * span.durationMs) / width + "%",
              }}
            />
          </div>
          <code>{duration(span.durationMs)}</code>
        </div>
      ))}
      <details className="trace-detail">
        <summary>
          {error ? (
            <>
              <CircleAlert />
              {error.type}
            </>
          ) : (
            <>
              <CircleCheck />
              No exception recorded
            </>
          )}
          <ChevronDown />
        </summary>
        <div className="mono">
          {error && (
            <>
              {error.message}
              <br />
              Event · {error.eventId}
              <br />
            </>
          )}
          Trace · {trace.id}
          {trace.correlation && (
            <>
              <br />
              Transaction · {trace.correlation.transactionId}
              <br />
              Root span · {trace.correlation.rootSpanId}
              <br />
              Comparison · {trace.correlation.comparisonId}
              <br />
              Proposal · {trace.correlation.proposalHash}
            </>
          )}
          <br />
          {trace.transaction}
          <br />
          {stamp(trace.startedAt)}
        </div>
      </details>
    </div>
  );
}

function Ledger({ o }: { o: Observation }) {
  return (
    <div className="inset ledger">
      <p>Responses to the same confirmation key</p>
      <div>
        <b>First request</b>
        <code>HTTP {o.first.status}</code>
        <code>{o.first.receipt}</code>
      </div>
      <div>
        <b>Retry</b>
        <code>HTTP {o.retry.status}</code>
        <code>{o.retry.receipt ?? "No receipt"}</code>
      </div>
      <p>
        Committed rows after retry ·{" "}
        {import.meta.env.MODE === "pages" ? "Browser memory" : "SQLite"}
      </p>
      {o.shipments.map((s) => (
        <div key={s.id}>
          <Package />
          <code>{s.id}</code>
          <code>{s.orderId}</code>
        </div>
      ))}
    </div>
  );
}

function Checks({ result }: { result: Result }) {
  const { observation: o, checks, verdict } = result;
  const matched = checks.filter((c) => c.passed).length;
  const traceMatches = corroboratesRetry(o.trace, expectations);
  const summary =
    verdict === "verified"
      ? "The retry reused the original receipt and left one shipment."
      : verdict === "inconclusive"
        ? "Business checks passed. The trace did not confirm a clean receipt reuse."
        : o.shipments.length > 1
          ? "The retry returned 200 and recorded a second shipment."
          : "The retry failed before returning the original receipt.";
  return (
    <div className="checks">
      <div className="interpret">
        <Outcome verdict={verdict} />
        <strong>
          {matched} of {checks.length} checks passed
        </strong>
      </div>
      <p>{summary}</p>
      <table>
        <thead>
          <tr>
            <th>Business check</th>
            <th>Expected</th>
            <th>Observed</th>
          </tr>
        </thead>
        <tbody>
          {checks.map((c) => (
            <tr key={c.id}>
              <th scope="row">{c.label}</th>
              <td>{c.expected}</td>
              <td>
                <span className={c.passed ? "good" : "bad"}>
                  {c.passed ? (
                    <Check aria-label="Pass" />
                  ) : (
                    <X aria-label="Fail" />
                  )}
                  {c.actual}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="trace-rule">
        <Workflow />
        Trace confirmation
        <code className={traceMatches ? "good" : "bad"}>
          {traceMatches ? "receipt.reuse" : "Missing clean reuse"}
        </code>
      </div>
    </div>
  );
}

export function Evidence({
  incident,
  result,
}: {
  incident: Observation;
  result?: Result;
}) {
  const [view, setView] = useState(result ? "Checks" : "Sentry trace");
  const o = result?.observation ?? incident;
  return (
    <section className="card evidence" aria-label="Inspection">
      <div className="tabs" role="group" aria-label="Evidence type">
        {(
          [
            ["Checks", ListChecks],
            ["Sentry trace", Activity],
            ["Ledger", Package],
          ] as const
        ).map(([name, Icon]) => (
          <button
            key={name}
            disabled={name === "Checks" && !result}
            aria-pressed={name === view}
            onClick={() => setView(name)}
          >
            <Icon />
            {name}
          </button>
        ))}
        <span className="meta">{label[o.variant]}</span>
      </div>
      {view === "Checks" && result && <Checks result={result} />}
      {view === "Sentry trace" && (
        <div className="inset traces">
          <div className="trace-source">
            <span>
              {o.trace.correlation?.intake
                ? "Development intake"
                : "Local Sentry SDK"}
            </span>
            <span>
              {o.trace.correlation
                ? "Comparison " + short(o.trace.correlation.comparisonId)
                : "Retry transaction"}
            </span>
          </div>
          {o.variant !== "broken" && <Waterfall observation={incident} />}
          <Waterfall observation={o} />
        </div>
      )}
      {view === "Ledger" && <Ledger o={o} />}
    </section>
  );
}

export function DecisionSource({ decision: d }: { decision: Decision }) {
  return (
    <div className="source">
      <span className="meta">
        <GitCommitHorizontal />
        {provenance(d)} · <code>{d.checkpoint}</code>
      </span>
      <h3>{d.title}</h3>
      <p>{d.rationale}</p>
      <small>{stamp(d.recordedAt)}</small>
    </div>
  );
}
