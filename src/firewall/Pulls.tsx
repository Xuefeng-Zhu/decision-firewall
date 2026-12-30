import { useState } from "react";
import {
  GitCommitHorizontal,
  GitPullRequest,
  ArrowRight,
  ArrowUpRight,
  RefreshCw,
  Check,
  CircleHelp,
  X,
} from "lucide-react";
import {
  checkName,
  sampleRepo,
  sampleBranch,
  type Report,
  type Decision,
} from "../../shared/pr";
import {
  ci,
  jobUrl,
  observations,
  policyUrl,
  recordedJob,
  revisions,
} from "./recording";
import { Source, date, short, External, type Operations } from "./App";
import { Install } from "./Rules";

const labels: Record<string, string> = {
  "retry.status": "Retry status",
  "retry.receipt": "Receipt matches",
  shipments: "Shipments",
};
const title = {
  passed: "Checks passed",
  failed: "Changes needed",
  incomplete: "Evidence incomplete",
};
const stateText = { pass: "Passed", fail: "Failed", missing: "Missing" };
const strip = (s: string) =>
  s.startsWith('"') && s.endsWith('"') ? s.slice(1, -1) : s;
const resultCount = (r: Report) =>
  r.assessment.results.filter((c) => c.status === "pass").length;
function observationFor(report: Report, d: Decision) {
  if (
    d.repo !== sampleRepo ||
    d.branch !== sampleBranch ||
    report.pull.number !== 1 ||
    report.pull.base !== "155f36cb77886d9a469ce7b333c864e2b72e5144"
  )
    return;
  return Object.values(observations).find(
    (job) => job.head === report.pull.head && job.digest === report.digest,
  );
}
function GitHubEvidence({ r, d }: { r: Report; d: Decision }) {
  const check = r.check;
  const sameJob =
    check && check.name === checkName(d.id) && check.sha === r.pull.head;
  const matched = recordedJob(r, d);
  const observation = observationFor(r, d);
  const status = matched
    ? matched.passed + "/3 passed"
    : check?.conclusion === "failure"
      ? "Job failed · inspect log"
      : check?.conclusion === "success"
        ? "Job succeeded · inspect log"
        : (check?.conclusion ?? check?.status ?? "").replaceAll("_", " ");
  return (
    <div className="fw-remote">
      <strong>GitHub Actions{matched && " · Run " + matched.run}</strong>
      {r.checkError ? (
        <small>GitHub status unavailable</small>
      ) : observation ? (
        <span className="fw-badge incomplete">
          <CircleHelp />
          <External url={jobUrl(observation)}>
            Evidence only · before approval
          </External>
        </span>
      ) : !sameJob ? (
        <small>No matching GitHub check yet</small>
      ) : (
        <>
          {matched && <External url={policyUrl}>Policy v{ci.version}</External>}
          <span
            className={
              "fw-badge " +
              (matched
                ? matched.conclusion === "success"
                  ? "passed"
                  : "failed"
                : "incomplete")
            }
          >
            {matched ? (
              matched.conclusion === "success" ? (
                <Check />
              ) : (
                <X />
              )
            ) : (
              <CircleHelp />
            )}
            <External url={check.url}>{status}</External>
          </span>
        </>
      )}
    </div>
  );
}
function Detail({ r, d, older }: { r: Report; d: Decision; older: boolean }) {
  const { assessment: a } = r;
  const count = resultCount(r);
  const Icon =
    a.verdict === "failed" ? X : a.verdict === "passed" ? Check : CircleHelp;
  const order = d.target.mode === "order";
  const reason =
    r.reason ??
    (order && r.observation?.shipmentCount === 2
      ? "One order produced two shipments."
      : order && a.verdict === "passed"
        ? "The retry reused the receipt and created no extra shipment."
        : a.verdict === "incomplete"
          ? "A required field is missing."
          : a.verdict === "passed"
            ? "The selected configuration meets the approved rule."
            : order
              ? "The retry did not preserve the original response."
              : "The configuration violates the approved rule.");
  return (
    <div className="fw-card fw-report">
      {older && (
        <div className="fw-older">Earlier revision · {short(r.pull.head)}</div>
      )}
      <div className={"fw-verdict " + a.verdict}>
        <div>
          <Icon />
        </div>
        <div>
          <span className="fw-local-label">
            Local {order ? "replay" : "config check"}
          </span>
          <h2>{title[a.verdict]}</h2>
          {reason}
        </div>
      </div>
      <GitHubEvidence r={r} d={d} />
      <div className="fw-between fw-pad">
        <h2>{d.policy.name}</h2>
        <small>
          {a.verdict === "incomplete"
            ? "Incomplete"
            : count + " of " + d.policy.rules.length + " passed"}
        </small>
      </div>
      {a.results.length > 0 && (
        <table aria-label="Business check results">
          <thead>
            <tr>
              <th>Check</th>
              <th>Expected</th>
              <th>Actual</th>
              <th>Result</th>
            </tr>
          </thead>
          <tbody>
            {a.results.map(({ rule, expected, actual, status }, i) => (
              <tr key={i}>
                <td>
                  {order
                    ? labels[rule.path]
                    : rule.path + (rule.op === "count" ? " · count" : "")}
                </td>
                <td data-label="Expected">
                  {order ? strip(expected) : expected}
                </td>
                <td data-label="Actual">{order ? strip(actual) : actual}</td>
                <td className={"fw-" + status}>
                  <span className="fw-inline">
                    {status === "pass" ? (
                      <Check />
                    ) : status === "fail" ? (
                      <X />
                    ) : (
                      <CircleHelp />
                    )}
                    {stateText[status]}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="fw-evidence">
        <small>Checked locally · {date(r.checkedAt)}</small>
        <details>
          <summary>Inspect evidence</summary>
          <p>Source at the tested commit</p>
          <External
            url={
              "https://github.com/" +
              d.repo +
              "/blob/" +
              r.pull.head +
              "/" +
              d.target.file
            }
          >
            {d.target.file}
          </External>
          <p>
            Rule version {d.version} · {checkName(d.id)}
          </p>
          <code>{d.id}</code>
          <p>PR head</p>
          <code>{r.pull.head}</code>
          <p>PR base</p>
          <code>{r.pull.base}</code>
          {r.digest && (
            <>
              <p>File SHA-256</p>
              <code>{r.digest}</code>
            </>
          )}
          {r.observation && <pre>{JSON.stringify(r.observation, null, 2)}</pre>}
        </details>
      </div>
    </div>
  );
}
export function Pulls(props: Operations & { auth: boolean }) {
  const { p, busy, act, auth } = props;
  const [selected, pick] = useState<number>();
  const [revision, choose] = useState<string>();
  const active = p.decisions[0];
  const now = p.pulls.find((pr) => pr.number === selected) ?? p.pulls[0];
  const runs = p.reports.filter(
    (r) => r.approval === active?.id && (!now || r.pull.number === now.number),
  );
  const current = runs.find(
    (r) => r.pull.head === now?.head && r.pull.base === now?.base,
  );
  const r =
    runs.find((item) => item.pull.head + item.pull.base === revision) ??
    current ??
    (!now ? runs[0] : undefined);
  const pull = now ?? r?.pull;
  const refresh = (
    <button
      disabled={busy}
      onClick={() => {
        choose(undefined);
        void act("sync");
      }}
    >
      <RefreshCw />
      Refresh
    </button>
  );
  const empty = !active || !pull || p.needsReview;
  const candidate = p.candidates[0];
  const sameCase =
    p.repo === sampleRepo &&
    p.branch === sampleBranch &&
    p.pulls.some(
      (pr) =>
        pr.number === 1 &&
        ((pr.base === ci.base &&
          (pr.head === revisions.quiet.head ||
            pr.head === revisions.fixed.head)) ||
          (p.preview &&
            (pr.head === observations.quiet.head ||
              pr.head === observations.fixed.head))),
    );
  return (
    <>
      <div className="fw-heading">
        <div>
          {p.pulls.length > 1 && !empty && (
            <select
              aria-label="Pull request"
              value={now?.number}
              onChange={(e) => {
                pick(Number(e.target.value));
                choose(undefined);
              }}
            >
              {p.pulls.map((pr) => (
                <option value={pr.number} key={pr.number}>
                  #{pr.number} {pr.title}
                </option>
              ))}
            </select>
          )}
          <h1>
            {empty ? (
              "Reviews"
            ) : (
              <>
                {pull.title}{" "}
                <a href={pull.url} target="_blank" rel="noreferrer">
                  #{pull.number}
                  <ArrowUpRight />
                </a>
              </>
            )}
          </h1>
          {empty ? (
            <p>
              {p.repo} · {p.branch}
            </p>
          ) : (
            <p className="fw-line">
              <GitPullRequest />
              {pull.branch}
              <ArrowRight />
              {p.branch} ·{" "}
              <External
                url={
                  "https://github.com/" +
                  p.repo +
                  "/commit/" +
                  (r?.pull.head ?? pull.head)
                }
              >
                {short(r?.pull.head ?? pull.head)}
              </External>
            </p>
          )}
        </div>
        {refresh}
      </div>
      {p.truncated && (
        <p className="fw-warning">
          Showing the five most recently updated open pull requests.
        </p>
      )}
      {!active || p.needsReview ? (
        <div className="fw-grid fw-wait">
          <section className="fw-card">
            <div className="fw-pad fw-between">
              <h2>
                {p.pulls.length
                  ? "Open pull requests"
                  : "No open pull requests"}
              </h2>
              <span className="fw-badge incomplete">
                <CircleHelp />{" "}
                {p.needsReview
                  ? "Review required"
                  : candidate
                    ? "Awaiting approval"
                    : "No rule"}
              </span>
            </div>
            {p.pulls.map((pr) => (
              <div key={pr.number} className="fw-queue">
                <GitPullRequest />
                <div>
                  <External url={pr.url}>
                    #{pr.number} {pr.title}
                  </External>
                  <p>
                    {pr.branch} <ArrowRight /> {p.branch} ·{" "}
                    <code>{short(pr.head)}</code>
                  </p>
                </div>
                {p.preview && (
                  <External url={pr.url + "/checks"}>GitHub checks</External>
                )}
              </div>
            ))}
            <div className="fw-pad">
              <h3>
                {p.needsReview
                  ? "Decision changed. Review it again."
                  : candidate
                    ? "Approve a rule first"
                    : "No matching decision found"}
              </h3>
              <p>
                {!candidate
                  ? "Add an explicit requirement to a decision file, then rescan history."
                  : p.preview
                    ? "This workflow only collects evidence. Until you install an approved rule, the job stays incomplete and GitHub shows it in red."
                    : "Confirm the original decision and the checks it requires. Local review will start after approval."}
              </p>
              <div className="fw-actions">
                <a className="fw-cta" href="#github/rules">
                  {candidate ? "Review rules" : "Scan details"} <ArrowRight />
                </a>
                {sameCase && (
                  <a href="#example">
                    See recorded comparison <ArrowRight />
                  </a>
                )}
              </div>
            </div>
          </section>
          <aside className="fw-card fw-pad">
            {candidate ? (
              <>
                <small>
                  {p.candidates.length === 1
                    ? "Suggested rule"
                    : "First of " + p.candidates.length + " suggested rules"}
                </small>
                <h2>{candidate.title}</h2>
                <Source repo={p.repo} item={candidate} />
              </>
            ) : (
              <>
                <h2>History scan</h2>
                <p>
                  Checked {p.sources} sources on {p.branch}. Open Rules for an
                  example of a supported decision.
                </p>
              </>
            )}
          </aside>
        </div>
      ) : (
        <div className="fw-grid">
          <div>
            {!now && (
              <section className="fw-card fw-pad">
                <h2>No open pull requests</h2>
                <p>
                  Waiting for a pull request into <b>{p.branch}</b>.{" "}
                  {runs.length > 0 ? "Earlier results appear below." : ""}
                </p>
              </section>
            )}
            {r ? (
              <Detail r={r} d={active} older={current !== r} />
            ) : now ? (
              <section className="fw-card fw-pad">
                <h2>No result for this revision</h2>
                <p>Check the source and refresh to try again.</p>
              </section>
            ) : null}
            {runs.length > 0 && (
              <section className="fw-card fw-revisions">
                <h2>Revisions</h2>
                {runs.map((item) => (
                  <button
                    key={item.pull.head + item.pull.base}
                    aria-pressed={r === item}
                    onClick={() => choose(item.pull.head + item.pull.base)}
                  >
                    <GitCommitHorizontal />
                    <code>{short(item.pull.head)}</code>
                    <span>
                      {item === current
                        ? "Latest"
                        : observationFor(item, active)
                          ? "Before approval"
                          : date(item.checkedAt)}
                    </span>
                    <strong className={"fw-" + item.assessment.verdict}>
                      {recordedJob(item, active) ? "CI · " : "Local · "}
                      {item.assessment.verdict === "incomplete"
                        ? "Incomplete"
                        : resultCount(item) +
                          "/" +
                          active.policy.rules.length +
                          " passed"}
                    </strong>
                  </button>
                ))}
              </section>
            )}
            <small className="fw-fresh">
              {p.error
                ? "Refresh paused"
                : "Last synced " +
                  (p.lastSync ? date(p.lastSync) : "—") +
                  " · Refreshes every " +
                  (auth ? "minute" : "10 minutes") +
                  " while open"}
            </small>
          </div>
          <aside className="fw-card fw-pad">
            <h2>Why this rule exists</h2>
            <Source repo={p.repo} item={active.source} />
            <hr />
            <small>Approved by</small>
            <p>
              {active.policy.reviewer} · v{active.version}
            </p>
            {sameCase && active.id === ci.policyId && (
              <small>Synthetic order fixture only</small>
            )}
            <a href="#github/rules" className="fw-inline">
              View rule <ArrowRight />
            </a>
            <Install {...props} />
          </aside>
        </div>
      )}
    </>
  );
}
