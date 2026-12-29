import { useState } from "react";
import {
  Check,
  Download,
  Plus,
  Trash2,
  RefreshCw,
  GitBranch,
  ArrowRight,
} from "lucide-react";
import { Source, date, short, type Operations } from "./App";
import type { Candidate } from "../../shared/discover-rules";
import type { Rule } from "../../shared/assessment";
import { orderPath, orderRules, checkName } from "../../shared/pr";

const blank: Rule = { path: "", op: "eq", value: "" };
const operations = {
  eq: "equals",
  count: "item count",
  same: "same as",
  gte: "at least",
  lte: "at most",
  exists: "exists",
};
export const orderChecks = [
  "Return HTTP 200 on retry",
  "Reuse the original receipt",
  "Create exactly one shipment",
];
export function Install({ p, busy, act }: Operations) {
  const active = p.decisions[0];
  if (!active) return null;
  const seen = p.reports.some((r) => r.approval === active.id && r.check);
  return (
    <details className="fw-install">
      <summary>
        {seen ? "GitHub Actions setup" : "Install automatic checks on GitHub"}
      </summary>
      <p>
        Local checks run while this page is open. To also run on GitHub, review
        the generated files and apply this patch in a clean checkout of{" "}
        <b>{p.repo}</b>. Commit them to <b>{p.branch}</b> through your usual
        review process.
      </p>
      <button disabled={busy} onClick={() => void act("installer")}>
        <Download />
        Download check setup
      </button>
      <pre>
        git apply --check decision-firewall.patch{"\n"}git apply
        decision-firewall.patch
      </pre>
      <small>
        Standard public GitHub runner · {checkName(active.id)}. This does not
        change branch protection. Updates only replace matching generated files.
      </small>
    </details>
  );
}
function Draft({ item, p, busy, act }: { item: Candidate } & Operations) {
  const [reviewer, write] = useState("");
  const [confirmed, confirm] = useState(false);
  const [resolved, resolve] = useState(false);
  const [file, select] = useState("");
  const [rules, edit] = useState<Rule[]>(
    item.rules.length ? item.rules : [blank],
  );
  const order = JSON.stringify(item.rules) === JSON.stringify(orderRules);
  function change(index: number, partial: Partial<Rule>) {
    edit(rules.map((r, i) => (i === index ? { ...r, ...partial } : r)));
    confirm(false);
  }
  const active = p.decisions[0];
  const approved =
    active &&
    !p.needsReview &&
    item.id === active.source.id &&
    active.source.quote === item.quote &&
    !!active.source.conflict === !!item.conflict;
  const [revise, show] = useState(false);
  return (
    <div className="fw-grid fw-draft">
      <section className="fw-card">
        <div className="fw-pad">
          <div className="fw-between">
            <h2>{item.title}</h2>
            {(!approved || revise) && (
              <span className="fw-badge incomplete">
                {item.conflict
                  ? "Conflicting sources"
                  : revise
                    ? "New version"
                    : "Needs approval"}
              </span>
            )}
          </div>
          <p>
            {approved && !revise
              ? "Active rule · version " + active.version
              : order
                ? "Repeat an order confirmation after the first response is lost."
                : "Map this decision to fields in a JSON configuration file."}
          </p>
        </div>
        {approved && !revise ? (
          <div className="fw-approved">
            <ul>
              {active.policy.rules.map((r, i) => (
                <li key={i}>
                  <Check />
                  {order
                    ? orderChecks[i]
                    : r.path + " " + operations[r.op] + " " + r.value}
                </li>
              ))}
            </ul>
            <div className="fw-pad">
              <small>
                Approved by {active.policy.reviewer} · {date(active.approvedAt)}
              </small>
              <div>
                <code>{active.target.file}</code>
              </div>
              <div className="fw-actions">
                <a href="#github/pulls">
                  View reviews <ArrowRight />
                </a>
                {!order && (
                  <button
                    onClick={() => {
                      show(true);
                      edit(active.policy.rules);
                      select(active.target.file);
                    }}
                  >
                    Revise
                  </button>
                )}
              </div>
              <Install p={p} busy={busy} act={act} />
            </div>
          </div>
        ) : (
          <form
            className="fw-form"
            onSubmit={(e) => {
              e.preventDefault();
              void act("approve", {
                id: item.id,
                approval: {
                  reviewer: reviewer.trim(),
                  confirmed,
                  resolved,
                  rules,
                  target: order
                    ? { mode: "order", file: orderPath }
                    : { mode: "json", file: file.trim() },
                },
              });
            }}
          >
            {order ? (
              <>
                <ol className="fw-checks">
                  {orderChecks.map((label, i) => (
                    <li key={label}>
                      <span>{i + 1}</span>
                      {label}
                    </li>
                  ))}
                </ol>
                <div className="fw-inset">
                  <small>
                    Runs the reviewed order handler against SQLite. Unrecognized
                    code is marked incomplete.
                  </small>
                  <code>{orderPath}</code>
                </div>
              </>
            ) : (
              <div className="fw-fields">
                <label>
                  JSON file in the repository
                  <input
                    required
                    placeholder="config/limits.json"
                    value={file}
                    onChange={(e) => {
                      select(e.target.value);
                      confirm(false);
                    }}
                  />
                </label>
                {rules.map((rule, i) => (
                  <div key={i} className="fw-rule">
                    <label>
                      Field
                      <input
                        required
                        placeholder="orders.limit"
                        value={rule.path}
                        onChange={(e) => change(i, { path: e.target.value })}
                      />
                    </label>
                    <label>
                      Comparison
                      <select
                        value={rule.op}
                        onChange={(e) =>
                          change(i, {
                            op: e.target.value as Rule["op"],
                            value: "",
                          })
                        }
                      >
                        {Object.entries(operations).map(([key, title]) => (
                          <option key={key} value={key}>
                            {title}
                          </option>
                        ))}
                      </select>
                    </label>
                    {rule.op !== "exists" && (
                      <label>
                        {rule.op === "same" ? "Other field" : "Value"}
                        <input
                          required
                          value={rule.value}
                          onChange={(e) => change(i, { value: e.target.value })}
                        />
                      </label>
                    )}
                    {rules.length > 1 && (
                      <button
                        type="button"
                        aria-label={"Remove check " + (i + 1)}
                        onClick={() => {
                          edit(rules.filter((_, idx) => idx !== i));
                          confirm(false);
                        }}
                      >
                        <Trash2 />
                      </button>
                    )}
                  </div>
                ))}
                <button
                  type="button"
                  disabled={rules.length >= 24}
                  onClick={() => {
                    edit([...rules, blank]);
                    confirm(false);
                  }}
                >
                  <Plus />
                  Add check
                </button>
                <small>
                  Checks the actual configuration in each PR. It does not
                  execute the service.
                </small>
              </div>
            )}
            <div className="fw-pad fw-form">
              <label>
                Reviewer alias
                <input
                  placeholder="Your name or team role"
                  maxLength={120}
                  required
                  value={reviewer}
                  onChange={(e) => {
                    write(e.target.value);
                    confirm(false);
                  }}
                />
              </label>
              {item.conflict && (
                <label className="fw-box">
                  <input
                    type="checkbox"
                    checked={resolved}
                    onChange={(e) => resolve(e.target.checked)}
                  />
                  I have resolved the conflicting decisions in this scan.
                </label>
              )}
              <label className="fw-box">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => confirm(e.target.checked)}
                />
                I reviewed the source and approve these checks for {p.branch}.
              </label>
              {active && (
                <small>
                  This will replace version {active.version} for future local
                  checks. Past results stay linked to their original version.
                </small>
              )}
              <div className="fw-actions">
                <button
                  className="primary"
                  disabled={
                    busy ||
                    !confirmed ||
                    !reviewer.trim() ||
                    (!!item.conflict && !resolved)
                  }
                >
                  Approve and check PRs
                  <ArrowRight />
                </button>
                {revise && (
                  <button type="button" onClick={() => show(false)}>
                    Cancel
                  </button>
                )}
              </div>
              <small>
                Approval is saved locally. GitHub setup is a separate, explicit
                step.
              </small>
            </div>
          </form>
        )}
      </section>
      <aside className="fw-card fw-pad">
        <h2>Original decision</h2>
        <Source repo={p.repo} item={item} />
        {!approved && p.pulls.length > 0 && (
          <>
            <hr />
            <small>Waiting for review</small>
            <a href="#github/pulls">
              {p.pulls.length === 1
                ? "#" + p.pulls[0].number + " " + p.pulls[0].title
                : p.pulls.length + " open pull requests"}{" "}
              <ArrowRight />
            </a>
          </>
        )}
      </aside>
    </div>
  );
}
export function Rules(props: Operations) {
  const { p, busy, act } = props;
  const [selected, choose] = useState(
    p.decisions[0]?.source.id ?? p.candidates[0]?.id,
  );
  const item = p.candidates.find((s) => s.id === selected) ?? p.candidates[0];
  return (
    <>
      <div className="fw-heading">
        <div>
          <h1>Rules</h1>
          <p className="fw-line">
            <GitBranch />
            <span>
              {p.branch} · {p.sources} sources scanned · {p.candidates.length}{" "}
              {p.candidates.length === 1 ? "suggestion" : "suggestions"}
            </span>
          </p>
        </div>
        <button
          disabled={busy}
          onClick={() =>
            void act("connect", { repo: p.repo, branch: p.branch })
          }
        >
          <RefreshCw />
          Rescan history
        </button>
      </div>
      {p.warnings.length > 0 && (
        <details className="fw-scan">
          <summary>
            Partial history scan · {p.warnings.length}{" "}
            {p.warnings.length === 1 ? "note" : "notes"}
          </summary>
          {p.warnings.map((w) => (
            <p key={w}>{w}</p>
          ))}
        </details>
      )}
      {p.candidates.length > 1 && (
        <label className="fw-select">
          Decision
          <select value={item.id} onChange={(e) => choose(e.target.value)}>
            {p.candidates.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title} · {short(c.sha)} {c.conflict ? "(conflict)" : ""}
              </option>
            ))}
          </select>
        </label>
      )}
      {item ? (
        <Draft
          {...props}
          key={item.id + ":" + p.decisions[0]?.version + ":" + p.scannedAt}
          item={item}
        />
      ) : (
        <section className="fw-card fw-pad fw-empty">
          <h2>No matching decisions found</h2>
          <p>
            We looked at up to 30 commit messages and four decision documents.
            Add an explicit requirement to a Markdown file in{" "}
            <code>docs/decisions/</code>, then rescan.
          </p>
          <p>Example for a configuration file</p>
          <code>orders.retryLimit must be at most 3.</code>
          <a href="#github/connect">
            Choose another repository <ArrowRight />
          </a>
        </section>
      )}
      {p.decisions.length > 1 && (
        <details className="fw-card fw-pad">
          <summary>Approval history</summary>
          {p.decisions.map((d) => (
            <p key={d.version}>
              v{d.version} · {d.policy.name} · {d.policy.reviewer} ·{" "}
              {date(d.approvedAt)}
            </p>
          ))}
        </details>
      )}
    </>
  );
}
