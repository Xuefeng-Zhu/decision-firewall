import { sentryLinks } from "./sentry-links";
import { useState } from "react";
import {
  CircleCheck,
  CircleX,
  CircleDashed,
  Download,
  Play,
  FileDown,
  FileUp,
  GitBranch,
  Printer,
  Trash2,
  History,
  ChevronRight,
  ScrollText,
  FileJson,
  LockKeyhole,
  FolderOpen,
} from "lucide-react";
import { type CaseFile, type Evaluation, type Revision } from "../shared/cases";
import type { Assessment } from "../shared/assessment";
import { appendedRun, downloadFile, pretty, operations } from "./work-data";
import { TaskHeader, ErrorNote, explain, RuleList } from "./ReviewEditor";
import { Modal, stamp, short } from "./ui";

export function Status({ value }: { value: Assessment["verdict"] }) {
  const [Icon, label] = (
    {
      passed: [CircleCheck, "Passed"],
      failed: [CircleX, "Failed"],
      incomplete: [CircleDashed, "Incomplete"],
    } as const
  )[value];
  return (
    <span className={"df-status df-" + value}>
      <Icon />
      {label}
    </span>
  );
}
function ContractButton({ version }: { version: Revision }) {
  return (
    <button
      onClick={() =>
        downloadFile(
          version.policy,
          "contract-v" + version.version + "-" + short(version.hash) + ".json",
          true,
        )
      }
    >
      <FileDown />
      Export contract
    </button>
  );
}
export function Score({ run }: { run?: Evaluation }) {
  return run ? (
    <span className="df-score">
      {Array.from(new Set(run.candidates.map((c) => c.assessment.verdict))).map(
        (v) => (
          <Status key={v} value={v} />
        ),
      )}
    </span>
  ) : (
    <span className="df-status df-incomplete">Awaiting evidence</span>
  );
}
function TraceLinks({ evidence }: { evidence: Record<string, unknown> }) {
  const links = sentryLinks(evidence);
  return links ? (
    <div className="df-inline team-traces">
      <a href={links.trace} target="_blank" rel="noreferrer">
        Sentry trace ↗
      </a>
      {links.event && (
        <a href={links.event} target="_blank" rel="noreferrer">
          Find event ↗
        </a>
      )}
    </div>
  ) : null;
}
export function ResultGrid({ run }: { run: Evaluation }) {
  const [issuesOnly, filter] = useState(false);
  const issues = run.candidates.some((c) => c.assessment.verdict !== "passed");
  return (
    <>
      <div className="df-split df-results">
        <h2>Check results</h2>
        {issues && (
          <label className="df-confirm">
            <input
              type="checkbox"
              checked={issuesOnly}
              onChange={(e) => filter(e.target.checked)}
            />
            Only checks with issues
          </label>
        )}
      </div>
      <div className="df-inputs">
        {run.candidates.map(
          ({ assessment: { results, verdict }, label, evidence }) => (
            <section className="df-result df-panel" key={label}>
              <div className="df-split">
                <h3>{label}</h3>
                <Status value={verdict} />
              </div>
              <p>
                {results.filter((r) => r.status === "pass").length} of{" "}
                {results.length} checks passed
              </p>
              <TraceLinks evidence={evidence} />
              {results.map(({ rule, status, expected, actual }, i) => {
                const Icon =
                  status === "pass"
                    ? CircleCheck
                    : status === "fail"
                      ? CircleX
                      : CircleDashed;
                return (
                  <div
                    key={i}
                    className={
                      "df-line df-" +
                      status +
                      (issuesOnly &&
                      run.candidates.every(
                        (c) => c.assessment.results[i].status === "pass",
                      )
                        ? " df-hide-check"
                        : "")
                    }
                  >
                    <Icon role="img" aria-label={status} />
                    <div>
                      <code>{rule.path}</code>
                      <small>
                        {operations[rule.op]}
                        {rule.op === "same" ? " " + rule.value : ""}
                      </small>
                      <dl>
                        <dt>Expected</dt>
                        <dd>
                          <code>{expected}</code>
                        </dd>
                        <dt>Actual</dt>
                        <dd>
                          <code>{actual}</code>
                        </dd>
                      </dl>
                    </div>
                  </div>
                );
              })}
              <details className="df-details">
                <summary>
                  <FileJson />
                  View evidence
                </summary>
                <pre>{pretty(evidence)}</pre>
              </details>
            </section>
          ),
        )}
      </div>
      <p className="df-fine">
        A pass covers only these checks on the supplied evidence. A missing
        field prevents a pass. A failed check takes precedence over missing
        fields.
      </p>
    </>
  );
}

function ImportRun({
  file,
  append,
}: {
  file: CaseFile;
  append: (next: CaseFile) => Promise<void>;
}) {
  const [open, toggle] = useState(false),
    [proposed, stage] = useState<CaseFile>(),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  const run = proposed?.runs.at(-1);
  return (
    <>
      <button
        onClick={() => {
          stage(undefined);
          fail("");
          toggle(true);
        }}
      >
        <FileUp />
        Import run
      </button>
      {open && (
        <Modal title="Import run" icon={FileUp} close={() => toggle(false)}>
          <div className="df-dialog df-stack">
            <p>
              Choose the JSON file generated with <code>--review</code>.
              Decision Firewall rechecks the results and requires exactly one
              new run on this review’s current history.
            </p>
            <label>
              Checked review file
              <input
                type="file"
                accept=".json,application/json"
                disabled={busy}
                onChange={async (e) => {
                  const input = e.target.files?.[0];
                  stage(undefined);
                  fail("");
                  if (!input) return;
                  lock(true);
                  try {
                    stage(await appendedRun(file, input));
                  } catch (e) {
                    fail(explain(e));
                  } finally {
                    lock(false);
                  }
                }}
              />
            </label>
            {run && (
              <>
                <h3>
                  Run {file.runs.length + 1} · {stamp(run.createdAt)}
                </h3>
                {run.candidates.map((c) => (
                  <div key={c.label} className="df-split">
                    <strong>{c.label}</strong>
                    <Status value={c.assessment.verdict} />
                  </div>
                ))}
              </>
            )}
            <ErrorNote>{error}</ErrorNote>
            <div className="df-actions">
              <button onClick={() => toggle(false)}>Cancel</button>
              <button
                className="primary"
                disabled={!proposed || busy}
                onClick={async () => {
                  if (!proposed) return;
                  lock(true);
                  try {
                    await append(proposed);
                  } catch (e) {
                    fail(explain(e));
                    lock(false);
                  }
                }}
              >
                Append run
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
export function Report({
  file,
  runId,
  append,
  remove,
}: {
  file: CaseFile;
  runId?: string;
  append: (next: CaseFile) => Promise<void>;
  remove: () => Promise<void>;
}) {
  const [confirm, show] = useState(false),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  const latest = file.revisions.at(-1)!;
  const run = runId
    ? file.runs.find((r) => r.id === runId)
    : file.runs.findLast((r) => r.revision === latest.hash);
  if (runId && !run)
    return (
      <>
        <h1>Run unavailable</h1>
        <a href={"#review/" + file.id}>View latest review</a>
      </>
    );
  const version =
    file.revisions.find((v) => v.hash === run?.revision) ?? latest;
  const policy = version.policy;
  return (
    <>
      <TaskHeader step={run ? 3 : 2} title={policy.name}>
        {policy.service} · Contract v{version.version}
        {run ? " · " + stamp(run.createdAt) : " · Awaiting evidence"}
      </TaskHeader>
      <div className="df-split df-tools">
        <div className="df-inline">
          <button
            className="primary"
            onClick={() =>
              (location.hash = "check/" + file.id + (run ? "/" + run.id : ""))
            }
          >
            <Play />
            {run ? "Run again" : "Add evidence"}
          </button>
          <button
            onClick={() =>
              downloadFile(
                file,
                "decision-firewall-" + short(file.id) + ".json",
              )
            }
          >
            <Download />
            Export review
          </button>
          <ImportRun file={file} append={append} />
          {run && (
            <button onClick={() => window.print()}>
              <Printer />
              Print
            </button>
          )}
        </div>
        {file.runs.length > 0 && (
          <select
            aria-label="Choose run"
            value={run?.id ?? ""}
            onChange={(e) =>
              (location.hash = "review/" + file.id + "/" + e.target.value)
            }
          >
            {!run && <option value="">No run for v{version.version}</option>}
            {file.runs.toReversed().map((r, i) => (
              <option key={r.id} value={r.id}>
                Run {file.runs.length - i} · v
                {file.revisions.find((v) => v.hash === r.revision)!.version} ·{" "}
                {short(r.hash)}
              </option>
            ))}
          </select>
        )}
      </div>
      {version !== latest && (
        <p className="df-note">
          Viewing a previous contract. A new run will use{" "}
          <a href={"#review/" + file.id}>
            the latest version (v{latest.version})
          </a>
          .
        </p>
      )}
      <section className="df-panel df-summary">
        <h2>
          <LockKeyhole />
          Approved contract · v{version.version}
        </h2>
        <p>{policy.rationale}</p>
        <small>
          {policy.reviewer} · {stamp(version.approvedAt)}
          {policy.source && " · " + policy.source}
        </small>
        <details className="df-details" open={!run}>
          <summary>Checks and verification details</summary>
          <RuleList revision={version} />
          <p>Contract SHA-256</p>
          <code>{version.hash}</code>
          {run && (
            <>
              <p>Run SHA-256</p>
              <code>{run.hash}</code>
            </>
          )}
          <p>
            Export includes all versions, observations and runs. Import
            recomputes every check and hash. These hashes cannot authenticate
            the reviewer or evidence.
          </p>
        </details>
      </section>
      {run && <ResultGrid key={run.id} run={run} />}
      <div className="df-split df-tools df-bottom">
        <div className="df-inline">
          <ContractButton version={version} />
          <button onClick={() => (location.hash = "edit/" + file.id)}>
            <GitBranch />
            New version
          </button>
        </div>
        <button className="df-remove" onClick={() => show(true)}>
          <Trash2 />
          Delete review
        </button>
      </div>
      {confirm && (
        <Modal icon={Trash2} title="Delete review?" close={() => show(false)}>
          <div className="df-dialog df-stack">
            <p>
              This removes “{latest.policy.name}” with all{" "}
              {file.revisions.length} contract versions and {file.runs.length}{" "}
              runs from this browser. Export a copy first if you need a backup.
            </p>
            <ErrorNote>{error}</ErrorNote>
            <div className="df-actions">
              <button onClick={() => show(false)}>Cancel</button>
              <button
                className="df-danger"
                disabled={busy}
                onClick={async () => {
                  lock(true);
                  try {
                    await remove();
                  } catch (e) {
                    fail(explain(e));
                    lock(false);
                  }
                }}
              >
                Delete permanently
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

export function Library({
  files,
  runs,
  start,
}: {
  files: CaseFile[];
  runs: boolean;
  start: () => void;
}) {
  const items = files
    .flatMap((file) =>
      runs
        ? file.runs.map((run) => ({
            file,
            run,
            version: file.revisions.find((v) => v.hash === run.revision)!,
            date: run.createdAt,
          }))
        : file.revisions.map((version) => ({
            file,
            version,
            run: undefined as Evaluation | undefined,
            date: version.approvedAt,
          })),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  const [query, search] = useState("");
  const visible = items.filter(({ version, run }) =>
    [
      version.policy.name,
      version.policy.service,
      version.policy.reviewer,
      run?.hash,
      version.hash,
    ]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <>
      <div className="df-title">
        <div>
          <h1>{runs ? "Run history" : "Contracts"}</h1>
          <p>
            {runs
              ? "Every comparison opens with the contract used at the time."
              : "Browse approved versions or export a contract to run it in CI."}
          </p>
        </div>
      </div>
      {!items.length ? (
        <section className="df-panel df-stack">
          <FolderOpen />
          <h2>{runs ? "No checks run yet" : "No approved contracts"}</h2>
          <p>Create a review or import a saved review file to get started.</p>
          <button className="primary" onClick={start}>
            New review
          </button>
        </section>
      ) : (
        <>
          <input
            type="search"
            className="df-search"
            placeholder="Search by contract, service, reviewer or hash"
            aria-label="Search history"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {!visible.length && <p>No matches. Try another search.</p>}
          <div className="df-list">
            {visible.map(({ file, version, run, date }) => {
              const Icon = runs ? History : ScrollText;
              const info = (
                <>
                  <Icon />
                  <div className="df-grow">
                    <strong>
                      {version.policy.name} · v{version.version}
                    </strong>
                    <small>
                      {version.policy.service} · {version.policy.reviewer} ·{" "}
                      {stamp(date)}
                    </small>
                  </div>
                </>
              );
              return run ? (
                <a
                  className="df-row"
                  key={run.id}
                  href={"#review/" + file.id + "/" + run.id}
                >
                  {info}
                  <Score run={run} />
                  <ChevronRight />
                </a>
              ) : (
                <details key={version.hash} className="df-details">
                  <summary className="df-row">
                    {info}
                    <code>{short(version.hash)}</code>
                  </summary>
                  <div className="df-detail-inset df-stack">
                    <p>{version.policy.rationale}</p>
                    {version.policy.source && <p>{version.policy.source}</p>}
                    <RuleList revision={version} />
                    <div className="df-inline">
                      <ContractButton version={version} />
                      <a href={"#review/" + file.id}>Latest review</a>
                      {version === file.revisions.at(-1) && (
                        <a href={"#edit/" + file.id}>New version</a>
                      )}
                    </div>
                  </div>
                </details>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
