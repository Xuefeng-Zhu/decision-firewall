import { useState } from "react";
import {
  Activity,
  GitCompareArrows,
  ChevronRight,
  GitCommitHorizontal,
  ScrollText,
  FileDiff,
  ArrowRight,
  Check,
  ShieldCheck,
  Link2,
  ChevronDown,
  Download,
} from "lucide-react";
import type {
  Observation,
  Run,
  Decision,
  Proposal,
  Contract,
  Variant,
} from "../shared/model";
import { Modal, Outcome, label, short, stamp, provenance } from "./ui";

export function Trail({
  incident,
  decision,
  contract,
  source,
  review,
  patches,
  trace,
  run,
}: {
  incident: Observation;
  decision: Decision;
  contract?: Contract;
  source: () => void;
  review: () => void;
  patches: () => void;
  trace: () => void;
  run?: Run;
}) {
  const legacy = run && !incident.proposal;
  return (
    <nav className="card trail" aria-label="Evidence trail">
      <button onClick={trace}>
        <i>
          <Activity />
        </i>
        <span>
          <small>
            Sentry incident
            {!run && <span className="preview-tag"> · Preview</span>}
          </small>
          <b>{short(incident.trace.errors[0].eventId)} · HTTP 500</b>
        </span>
      </button>
      <ChevronRight />
      <button onClick={source}>
        <i>
          <GitCommitHorizontal />
        </i>
        <span>
          <small>{provenance(decision)}</small>
          <b>{decision.title}</b>
        </span>
      </button>
      <ChevronRight />
      <button onClick={review}>
        <i>{contract ? <ShieldCheck /> : <ScrollText />}</i>
        <span>
          <small>Contract {contract && "v" + contract.version}</small>
          <b>{contract ? "Approved · " + contract.reviewer : "Needs review"}</b>
        </span>
      </button>
      <ChevronRight />
      <button onClick={patches} disabled={!!legacy}>
        <i>
          <GitCompareArrows />
        </i>
        <span>
          <small>Git proposals</small>
          <b>
            {legacy
              ? "Legacy run"
              : run
                ? "Compare patches"
                : "Preview 2 patches"}
          </b>
        </span>
      </button>
    </nav>
  );
}

export function Proof({
  decision,
  commentary,
  open = false,
}: {
  decision: Decision;
  commentary: string;
  open?: boolean;
}) {
  const p = decision.proof;
  if (!p) return null;
  return (
    <details className="proof" open={open}>
      <summary>
        <Link2 />
        Verify decision history
        <ChevronDown />
      </summary>
      <div>
        <div className="pathway">
          <div>
            <GitCommitHorizontal />
            <span>
              <strong>{p.decisionPath}</strong>
              <small>Decision · {short(p.commit)}</small>
            </span>
          </div>
          <ArrowRight />
          <div>
            <FileDiff />
            <span>
              <strong>{p.editPath}</strong>
              <small>Later edit · {short(p.editCommit)}</small>
            </span>
          </div>
        </div>
        <h3>Original instruction</h3>
        <blockquote>{p.transcriptExcerpt}</blockquote>
        <p className="help">
          Entire captured this session with {p.agent} and {p.model} in a
          synthetic shop repository.
        </p>
        <h3>Model commentary</h3>
        <blockquote>{commentary}</blockquote>
        <p className="help">
          Excluded from the rule. A duplicate shipment does not establish that
          the original receipt ID was lost.
        </p>
        <details className="refs">
          <summary>
            Commit and transcript references
            <ChevronDown />
          </summary>
          <dl>
            {Object.entries({
              "Decision commit": p.commit,
              "Entire ref": p.checkpointRef,
              "Checkpoint commit": p.checkpointCommit,
              Session: p.sessionId,
              "Transcript SHA-256": p.transcriptSha256,
              "Handler commit": p.editCommit,
              "Handler SHA-256": p.editBlobSha256,
            }).map(([term, value]) => (
              <div key={term}>
                <dt>{term}</dt>
                <dd>
                  <code>{value}</code>
                </dd>
              </div>
            ))}
          </dl>
        </details>
      </div>
    </details>
  );
}

export function Incident({
  incident,
  close,
  source,
  preview,
}: {
  incident: Observation;
  preview: boolean;
  close: () => void;
  source: () => void;
}) {
  const { trace, proposal } = incident,
    event = trace.errors[0];
  return (
    <Modal icon={Activity} title="Sentry incident" close={close}>
      <div className="modal-body incident-dialog">
        <h3 className="bad">{event.type}</h3>
        <p>{event.message}</p>
        <code>{trace.transaction}</code>
        <dl>
          {Object.entries({
            Captured: stamp(trace.startedAt),
            Event: event.eventId,
            Trace: trace.id,
            ...(trace.correlation
              ? {
                  Comparison: trace.correlation.comparisonId,
                  Transaction: trace.correlation.transactionId,
                }
              : {}),
            ...(proposal
              ? {
                  "Edit site": proposal.path,
                  "Baseline SHA-256": proposal.baseHash,
                }
              : {}),
          }).map(([key, value]) => (
            <div key={key}>
              <dt>{key}</dt>
              <dd>
                <code>{value}</code>
              </dd>
            </div>
          ))}
        </dl>
        {preview && (
          <p>
            This preview uses a single synthetic retry. Each replay captures a
            fresh baseline with both proposals.
          </p>
        )}
        <small>
          {trace.correlation?.intake
            ? "Development intake accepted · Check indexing separately"
            : "Local SDK transport · Synthetic retry · No hosted ingestion"}
        </small>
      </div>
      <div className="modal-foot">
        <button className="primary" onClick={source}>
          Open decision <ArrowRight />
        </button>
      </div>
    </Modal>
  );
}

function saveDiff(p: Proposal) {
  const url = URL.createObjectURL(new Blob([p.diff], { type: "text/plain" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = p.variant + ".patch";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function Patches({
  proposals,
  run,
  active,
  close,
  review,
  canReplay,
  replay,
}: {
  proposals: Proposal[];
  run?: Run;
  active: Variant;
  close: () => void;
  review: () => void;
  canReplay: boolean;
  replay: () => void;
}) {
  const [selected, select] = useState(active === "broken" ? "quiet" : active);
  const [file, toggle] = useState(false);
  const result = run?.results.find((r) => r.observation.variant === selected);
  const proposal =
    result?.observation.proposal ??
    proposals.find((p) => p.variant === selected)!;
  const lines = (
    file ? proposal.after : proposal.diff.split("\n").slice(4).join("\n")
  )
    .trimEnd()
    .split("\n");
  return (
    <Modal title="Compare Git proposals" icon={GitCompareArrows} close={close}>
      <div className="modal-body patch-view">
        <div className="patch-select">
          {(["quiet", "fixed"] as const).map((v) => (
            <button
              key={v}
              aria-pressed={selected === v}
              onClick={() => select(v)}
            >
              {label[v]}
            </button>
          ))}
          {result && <Outcome verdict={result.verdict} />}
        </div>
        <p>
          {selected === "quiet"
            ? "Remove the duplicate-order guard. The request continues to the insert."
            : "Return the stored receipt before reaching the shipment insert."}
        </p>
        <div className="file-head">
          <code>{proposal.path}</code>
          <button onClick={() => toggle(!file)}>
            {file ? "Show diff" : "Full file"}
          </button>
        </div>
        <pre tabIndex={0} aria-label={file ? "Resulting file" : "Git diff"}>
          {lines.map((l, i) => (
            <span
              key={i}
              className={
                file
                  ? ""
                  : l.startsWith("+")
                    ? "add"
                    : l.startsWith("-")
                      ? "remove"
                      : l.startsWith("@")
                        ? "hunk"
                        : ""
              }
            >
              {l + "\n"}
            </span>
          ))}
        </pre>
        <div className="blob-meta">
          <code>{short(proposal.baseBlob)}</code>
          <ArrowRight />
          <code>{short(proposal.resultBlob)}</code>
          <button onClick={() => saveDiff(proposal)}>
            <Download />
            Save diff
          </button>
        </div>
        <small>
          <Check />{" "}
          {result
            ? import.meta.env.MODE === "pages"
              ? "Executed in this tab from a verified Git patch."
              : "Executed in a disposable Git repository."
            : "Checked against a disposable Git index."}{" "}
          Both diffs are authored examples. No merge or user repository changes.
        </small>
        <details className="refs">
          <summary>
            Patch references
            <ChevronDown />
          </summary>
          <dl>
            <dt>Diff SHA-256</dt>
            <dd>
              <code>{proposal.diffHash}</code>
            </dd>
            <dt>Proposal digest</dt>
            <dd>
              <code>{proposal.hash}</code>
            </dd>
            {result && (
              <>
                <dt>Sentry trace</dt>
                <dd>
                  <code>{result.observation.trace.id}</code>
                </dd>
              </>
            )}
          </dl>
        </details>
      </div>
      <div className="modal-foot">
        <button onClick={close}>Done</button>
        {!run &&
          (canReplay ? (
            <button className="primary" onClick={replay}>
              Run replay
            </button>
          ) : (
            <button className="primary" onClick={review}>
              Review contract
            </button>
          ))}
      </div>
    </Modal>
  );
}
