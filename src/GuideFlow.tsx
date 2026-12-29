import { useEffect, useRef, useState } from "react";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  FileDiff,
  GitCommitHorizontal,
  LockKeyhole,
  Package,
  Play,
  Route,
  X,
} from "lucide-react";
import type {
  Observation,
  Result,
  Run,
  Variant,
  Workspace,
} from "../shared/model";
import { Modal, Outcome, Parcel, request, short, stamp } from "./ui";
import { Proof } from "./Trail";
import { PolicyList } from "./Evidence";

const stages = ["Incident", "Decision", "Quiet patch", "Correct fix"];

function Fault({
  incident,
  preview,
}: {
  incident: Observation;
  preview: boolean;
}) {
  const { trace, first, retry, orderId } = incident;
  const event = trace.errors[0];
  return (
    <>
      <h3>A retry triggers an error</h3>
      <p>
        The first request succeeded, but the response never reached the
        customer. The client sent the same confirmation again.
      </p>
      <div className="guided-order">
        <div>
          <Parcel />
          <b>{orderId}</b>
          <small>Synthetic order</small>
        </div>
        <ol>
          <li>
            <CircleCheck className="good" />
            <div>
              <b>Order confirmed</b>
              <small>
                HTTP {first.status} · {first.receipt}
              </small>
            </div>
          </li>
          <li>
            <X />
            <div>
              <b>Response lost</b>
              <small>Retry with the same key</small>
            </div>
          </li>
          <li>
            <CircleAlert className="bad" />
            <div>
              <b>Retry failed</b>
              <small className="bad">
                HTTP {retry.status} · {event.type}
              </small>
            </div>
          </li>
        </ol>
      </div>
      <div className="guided-record">
        <b>
          <Activity />{" "}
          {trace.correlation?.intake
            ? "Development intake"
            : "Local Sentry SDK"}{" "}
          · {trace.errors.length}{" "}
          {trace.errors.length === 1 ? "error" : "errors"}
          {preview && " · Preview"}
        </b>
        <code>{trace.transaction}</code>
        <small>
          Event {short(event.eventId)} · Trace {short(trace.id)}
        </small>
      </div>
      <p>
        What should the retry have done? The team recorded that decision before
        the handler was written.
      </p>
    </>
  );
}

function InspectResult({ result, run }: { result: Result; run: Run }) {
  const o = result.observation;
  const fixed = o.variant === "fixed";
  const trace = o.trace;
  const quiet = run.results[1].observation;
  const confirmed = result.verdict === "verified";
  const duplicate = o.shipments.length > 1;
  const errors = trace.errors.length;
  const passed = result.checks.filter((c) => c.passed).length;
  const title =
    fixed && confirmed
      ? "The original receipt is reused"
      : !fixed && !errors && duplicate
        ? "A quiet trace, two shipments"
        : fixed
          ? "Inspect the proposed fix"
          : "Inspect the quiet patch";
  return (
    <>
      <div className="guided-title">
        <h3>{title}</h3>
        <Outcome verdict={result.verdict} />
      </div>
      <p>
        {fixed
          ? "This patch returns the stored receipt before reaching the insert."
          : "This patch removes the duplicate-order guard. The retry reaches the shipment insert again."}
      </p>
      <div className="guided-totals">
        <div>
          <small>Retry</small>
          <strong>HTTP {o.retry.status}</strong>
        </div>
        <div>
          <small>Sentry</small>
          <strong>
            {errors} {errors === 1 ? "error" : "errors"}
          </strong>
        </div>
        <div>
          <small>Checks passed</small>
          <strong className={passed === result.checks.length ? "good" : "bad"}>
            {passed} of {result.checks.length}
          </strong>
        </div>
      </div>
      <div className="guided-rows">
        <div>
          <span>Original receipt</span>
          <code>{o.first.receipt}</code>
        </div>
        <div>
          <span>Retry receipt</span>
          <code
            className={o.retry.receipt === o.first.receipt ? "good" : "bad"}
          >
            {o.retry.receipt ?? "No receipt"}
          </code>
        </div>
        <div>
          <span>Shipment ledger</span>
          <div>
            {o.shipments.map((s, i) => (
              <code key={s.id} className={i > 0 ? "bad" : ""}>
                <Package />
                {s.id}
              </code>
            ))}
          </div>
        </div>
        <div>
          <span>Retry trace</span>
          <div>
            {trace.spans.map((s, i) => (
              <code key={i}>{s.name}</code>
            ))}
          </div>
        </div>
      </div>
      <div className="guided-conclusion">
        {confirmed ? (
          <CircleCheck className="good" />
        ) : (
          <CircleAlert className="bad" />
        )}
        <p>
          {fixed && confirmed && quiet.retry.status === o.retry.status
            ? `Both patches returned HTTP ${o.retry.status}. The quiet patch stored ${quiet.shipments.length} shipments. This one stored ${o.shipments.length} and preserved the receipt.`
            : duplicate
              ? `The contract allows one shipment. The ledger contains ${o.shipments.length} rows for ${o.orderId}.`
              : "Inspect the recorded checks and spans in the incident workspace."}
        </p>
      </div>
      {o.proposal && (
        <details className="refs guided-diff">
          <summary>
            <FileDiff />
            Inspect executed diff · {short(o.proposal.hash)}
            <ChevronDown />
          </summary>
          <pre tabIndex={0}>{o.proposal.diff}</pre>
          <small>
            Comparison {short(run.id)} · Trace {short(trace.id)}
          </small>
        </details>
      )}
    </>
  );
}

export function GuideFlow({
  workspace,
  close,
  update,
}: {
  workspace: Workspace;
  close: () => void;
  update: (workspace: Workspace, variant: Variant) => void;
}) {
  const [step, setStep] = useState(0);
  const [reviewer, setReviewer] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const body = useRef<HTMLDivElement>(null);
  const head = workspace.contracts.at(-1);
  const source = workspace.linked;
  const verified =
    head?.decision.proof && head.decision.proof.commit === source.proof?.commit;
  const run = workspace.runs.findLast((r) => r.contractHash === head?.hash);
  const ready = verified && run?.results.every((r) => r.observation.proposal);
  const version = (head?.version ?? 0) + 1;
  useEffect(() => {
    const area = body.current!;
    area.scrollTop = 0;
    area.focus({ preventScroll: true });
  }, [step, verified]);

  function move(to: number) {
    setError("");
    setStep(to);
    if (to >= 2) update(workspace, to === 2 ? "quiet" : "fixed");
  }
  async function submit() {
    if (
      busy ||
      (!verified && (!confirmed || reviewer.trim().length < 2 || !source.proof))
    )
      return;
    setError("");
    setBusy(true);
    try {
      const next = verified
        ? await request<Workspace>("replay", { head: head!.hash })
        : await request<Workspace>("approve", {
            head: head?.hash ?? null,
            reviewer: reviewer.trim(),
            note: "",
            confirmed,
            verifiedCommit: source.proof!.commit,
          });
      update(next, verified ? "quiet" : "broken");
      if (verified) setStep(2);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Guided review"
      icon={Route}
      close={() => {
        if (!busy) close();
      }}
    >
      <ol className="guided-progress" aria-label="Review steps">
        {stages.map((stage, i) => (
          <li
            key={stage}
            aria-current={i === step ? "step" : undefined}
            className={i < step ? "done" : ""}
          >
            <span aria-hidden="true">{i < step ? <Check /> : i + 1}</span>
            {stage}
          </li>
        ))}
      </ol>
      <div
        ref={body}
        className="modal-body guided"
        tabIndex={-1}
        role="region"
        aria-label={`Step ${step + 1} of 4 · ${stages[step]}`}
      >
        {step === 0 && <Fault incident={workspace.incident} preview={!run} />}
        {step === 1 && (
          <>
            <h3>{source.title}</h3>
            <div className="guided-decision">
              <b>
                <GitCommitHorizontal /> Entire checkpoint ·{" "}
                {short(source.checkpoint)}
              </b>
              <p>{source.rationale}</p>
              <small>
                {source.proof?.decisionPath} ·{" "}
                {short(source.proof?.commit ?? "")}
              </small>
            </div>
            <Proof decision={source} commentary={workspace.commentary} />
            <b>Acceptance criteria</b>
            <PolicyList />
            {verified && head ? (
              <>
                <div className="guided-approved">
                  <CircleCheck />
                  <div>
                    Contract v{head.version} approved by {head.reviewer}
                    <small>{stamp(head.approvedAt)}</small>
                  </div>
                </div>
                <p>
                  {workspace.reference
                    ? "Replay the original and both authored patches in this tab."
                    : "Replay the original and both authored patches in disposable local checkouts."}{" "}
                  Each starts with an empty shipment ledger. Nothing is merged.
                </p>
              </>
            ) : (
              <>
                {head && (
                  <p>
                    This creates a new version using the verified checkpoint.
                    Version {head.version} and its evidence stay in history.
                  </p>
                )}
                <label className="field">
                  Reviewer alias
                  <input
                    autoComplete="off"
                    required
                    minLength={2}
                    maxLength={40}
                    placeholder={
                      workspace.reference
                        ? "Synthetic alias for this tab"
                        : "Local alias, 2–40 characters"
                    }
                    value={reviewer}
                    disabled={busy}
                    onChange={(e) => setReviewer(e.target.value)}
                  />
                </label>
                <label className="confirm">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    disabled={busy}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />
                  I reviewed the decision and approve these checks for order
                  retries.
                </label>
              </>
            )}
          </>
        )}
        {step >= 2 && run && (
          <InspectResult key={step} result={run.results[step - 1]} run={run} />
        )}
      </div>
      {error && (
        <div role="alert" className="problem guided-problem">
          {error}
          <button onClick={() => location.reload()}>Refresh</button>
        </div>
      )}
      <span className="sr" role="status">
        {busy
          ? verified
            ? "Replaying the original and both patches."
            : "Saving contract."
          : ""}
      </span>
      <div className="modal-foot guided-controls">
        {step > 0 && (
          <button
            className="guided-back"
            disabled={busy}
            onClick={() => move(step - 1)}
          >
            <ArrowLeft />
            Back
          </button>
        )}
        {step === 0 && (
          <button className="primary" onClick={() => move(1)}>
            Review Entire decision <ArrowRight />
          </button>
        )}
        {step === 1 &&
          (verified ? (
            <>
              {ready && (
                <button disabled={busy} onClick={() => move(2)}>
                  View saved replay
                </button>
              )}
              <button className="primary" disabled={busy} onClick={submit}>
                <Play />
                {busy ? "Replaying…" : "Replay both patches"}
              </button>
            </>
          ) : (
            <button
              className="primary"
              disabled={
                busy ||
                !confirmed ||
                reviewer.trim().length < 2 ||
                !source.proof
              }
              onClick={submit}
            >
              <LockKeyhole />
              {busy ? "Approving…" : "Approve v" + version}
            </button>
          ))}
        {step === 2 && (
          <button className="primary" onClick={() => move(3)}>
            Inspect correct fix <ArrowRight />
          </button>
        )}
        {step === 3 && (
          <>
            <button onClick={close}>Inspect replay</button>
            <a href="#study" onClick={close}>
              Open memory study <ArrowRight />
            </a>
          </>
        )}
      </div>
    </Modal>
  );
}
