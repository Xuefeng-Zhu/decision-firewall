import { useState, useRef } from "react";
import {
  LockKeyhole,
  History,
  ScrollText,
  Upload,
  Download,
  GitCommitHorizontal,
  Play,
  ArrowRight,
  BookOpen,
  RotateCcw,
} from "lucide-react";
import type { Contract, Decision, Run, Workspace } from "../shared/model";
import { Proof } from "./Trail";
import { DecisionSource, PolicyList } from "./Evidence";
import { Modal, download, request, short, stamp, provenance } from "./ui";

type DialogProps = { workspace: Workspace; close: () => void };

export function Review({
  workspace,
  close,
  approved,
  readOnly,
  showProof,
}: {
  approved: (next: Workspace) => void;
  readOnly?: Contract;
  showProof?: boolean;
} & DialogProps) {
  const previous = workspace.contracts.at(-1);
  const base = readOnly ?? previous;
  const [editing, setEditing] = useState(!base);
  const [decision, setDecision] = useState(base?.decision ?? workspace.linked);
  const [input, setInput] = useState<unknown>();
  const [reviewer, setReviewer] = useState("");
  const [note, setNote] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const version = (previous?.version ?? 0) + 1;
  async function load(file: File) {
    setError("");
    setBusy(true);
    setAccepted(false);
    try {
      if (file.size > 65536)
        throw new Error("Choose a checkpoint up to 64 KiB.");
      const checkpoint = JSON.parse(await file.text());
      const imported = await request<Decision>("import", { checkpoint });
      setInput(checkpoint);
      setDecision(imported);
    } catch (e) {
      setError(
        e instanceof SyntaxError
          ? "Choose a valid JSON file."
          : (e as Error).message,
      );
    } finally {
      setBusy(false);
    }
  }
  async function submit() {
    if (!accepted || busy || error) return;
    setBusy(true);
    try {
      approved(
        await request<Workspace>("approve", {
          reviewer,
          note,
          head: previous?.hash ?? null,
          confirmed: accepted,
          checkpoint: input,
          useSample: !workspace.reference && decision === workspace.sample,
          verifiedCommit: decision.proof?.commit,
        }),
      );
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <Modal
      title={
        editing
          ? "Review contract v" + version
          : "Approved contract v" + base?.version
      }
      icon={ScrollText}
      close={() => {
        if (!busy) close();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="modal-body">
          <DecisionSource decision={decision} />
          <Proof
            decision={decision}
            commentary={workspace.commentary}
            open={showProof}
          />
          {editing && !workspace.reference && (
            <>
              <div className="import-actions">
                <input
                  hidden
                  ref={file}
                  type="file"
                  aria-label="Checkpoint JSON"
                  accept=".json,application/json"
                  onChange={(e) => {
                    const chosen = e.target.files?.[0];
                    if (chosen) void load(chosen);
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => file.current?.click()}
                >
                  <Upload />
                  Import Entire JSON
                </button>
                {(!decision.proof || error) && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setInput(undefined);
                      setDecision(workspace.linked);
                      setAccepted(false);
                      setError("");
                    }}
                  >
                    Use checkpoint
                  </button>
                )}
                {(decision !== workspace.sample || error) && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setInput(undefined);
                      setDecision(workspace.sample);
                      setAccepted(false);
                      setError("");
                    }}
                  >
                    Use sample
                  </button>
                )}
              </div>
              <p className="help">
                Only use sanitized synthetic checkpoint summaries up to 64 KiB.
                Imports supply context. The checks below stay fixed.
              </p>
            </>
          )}
          {editing && workspace.reference && (
            <p className="help">
              Use a synthetic alias. Your review stays in this tab. Only the
              published Entire checkpoint is available here.
            </p>
          )}
          <h3>Acceptance criteria</h3>
          <PolicyList />
          {editing ? (
            <>
              <label className="field">
                Reviewer alias
                <input
                  autoComplete="off"
                  required
                  minLength={2}
                  maxLength={40}
                  value={reviewer}
                  placeholder="Use a local alias"
                  onChange={(e) => setReviewer(e.target.value)}
                />
              </label>
              <label className="field">
                Review note (optional)
                <input
                  maxLength={240}
                  value={note}
                  placeholder="Why this policy applies"
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              <label className="confirm">
                <input
                  type="checkbox"
                  required
                  checked={accepted}
                  onChange={(e) => setAccepted(e.target.checked)}
                />
                I reviewed the decision and approve these checks for order
                retries.
              </label>
            </>
          ) : (
            base && (
              <div className="signed">
                <strong>Approved by {base.reviewer}</strong>
                <br />
                {stamp(base.approvedAt)}
                {base.note && <p>{base.note}</p>}
                <p>SHA-256</p>
                <code>{base.hash}</code>
                {base.previous && (
                  <>
                    <p>Previous version</p>
                    <code>{base.previous}</code>
                  </>
                )}
              </div>
            )
          )}
          {error && (
            <p role="alert" className="problem">
              {error}{" "}
              {error.includes("Refresh") && (
                <button type="button" onClick={() => location.reload()}>
                  Refresh
                </button>
              )}
            </p>
          )}
        </div>
        <div className="modal-foot">
          <button type="button" disabled={busy} onClick={close}>
            {editing ? "Cancel" : "Close review"}
          </button>
          {editing ? (
            <button
              className="primary"
              type="submit"
              disabled={
                busy || !accepted || reviewer.trim().length < 2 || !!error
              }
            >
              <LockKeyhole />
              Approve v{version}
            </button>
          ) : (
            !readOnly && (
              <button
                type="button"
                className="primary"
                onClick={() => setEditing(true)}
              >
                New version
                <ArrowRight />
              </button>
            )
          )}
        </div>
      </form>
    </Modal>
  );
}

export function Timeline({
  workspace,
  close,
  showRun,
  review,
}: { showRun: (r: Run) => void; review: (c: Contract) => void } & DialogProps) {
  return (
    <Modal title="Evidence timeline" icon={History} close={close}>
      <div className="modal-body timeline">
        {!workspace.contracts.length && (
          <>
            <DecisionSource decision={workspace.linked} />
            <p>
              No approved versions yet. Open the contract to start a review.
            </p>
          </>
        )}
        {workspace.contracts.toReversed().map((c) => (
          <div key={c.hash} className="version">
            <h3>Contract v{c.version}</h3>
            <ol>
              {workspace.runs
                .filter((r) => r.contractHash === c.hash)
                .reverse()
                .map((r) => (
                  <li key={r.id}>
                    <Play />
                    <div>
                      <strong>Replay {short(r.hash)}</strong>
                      <small>{stamp(r.performedAt)}</small>
                      <small className="bad">
                        Incident ·{" "}
                        {short(
                          r.results[0].observation.trace.errors[0].eventId,
                        )}
                      </small>
                    </div>
                    <button onClick={() => showRun(r)}>Inspect</button>
                    <button
                      aria-label={"Export run " + short(r.hash)}
                      onClick={() => download(workspace, r)}
                    >
                      <Download />
                    </button>
                  </li>
                ))}
              <li>
                <LockKeyhole />
                <div>
                  <strong>Approved by {c.reviewer}</strong>
                  <small>{stamp(c.approvedAt)}</small>
                </div>
                <button onClick={() => review(c)}>Review</button>
              </li>
              <li>
                <GitCommitHorizontal />
                <div>
                  <strong>
                    {provenance(c.decision)} · {short(c.decision.checkpoint)}
                  </strong>
                  <small>{stamp(c.decision.recordedAt)}</small>
                </div>
              </li>
            </ol>
          </div>
        ))}
      </div>
    </Modal>
  );
}

export function Guide({ workspace, close }: DialogProps) {
  return (
    <Modal title="How to review this incident" icon={BookOpen} close={close}>
      <div className="modal-body guide">
        <h3>1. Review the decision</h3>
        <p>
          A customer retries a confirmation after losing the response. Check the
          recorded Entire decision
          {workspace.reference ? "" : " or import sanitized synthetic JSON"}.
          Approve the contract with a local alias.
        </p>
        <h3>2. Replay the order</h3>
        <p>
          Each implementation receives the same request twice in a fresh
          shipment ledger. Select a row to compare the response, shipment
          records and spans.
        </p>
        <h3>3. Check the repair</h3>
        <p>
          Even a clean trace can hide a duplicate shipment. Verification
          requires three business checks and a successful receipt reuse trace.
          {workspace.reference
            ? "The browser runs handlers built from the reviewed Git diffs."
            : "Patches run only in disposable local Git checkouts."}{" "}
          Nothing is merged or deployed.
        </p>
        <h3>4. Compare the model</h3>
        <p>
          Open Memory study to compare 22 saved Mistral 5 Flash attempts across
          11 incidents. Recheck them offline, inspect the earlier Qwen study or
          try a two-file repair yourself.
        </p>
        {workspace.reference ? (
          <>
            <h3>Browser demo</h3>
            <p>
              A local Convex instance verified the reference approval and replay
              when the site was built. The browser runs new comparisons with the
              Sentry Browser SDK and an in-memory shipment ledger. Use a
              synthetic alias. Reviews stay in this tab until you close it.
              Export evidence to keep it.
            </p>
            <p>
              <a href={import.meta.env.BASE_URL + "demo.mp4"}>
                Watch the walkthrough
              </a>{" "}
              ·{" "}
              <a href={import.meta.env.BASE_URL + "third-party.txt"}>
                Third-party notices
              </a>
            </p>
          </>
        ) : (
          <>
            <h3>Local workspace</h3>
            <p>
              {workspace.engine} stores approvals and runs locally. The Sentry
              SDK delivers events in memory. No cloud account is connected.
              History keeps older versions and their evidence.
            </p>
          </>
        )}
      </div>
      <div className="modal-foot">
        <button onClick={close}>
          <RotateCcw />
          Back to review
        </button>
      </div>
    </Modal>
  );
}
