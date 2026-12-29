import { useState, useEffect } from "react";
import {
  ChevronDown,
  ChevronRight,
  FileCode2,
  GitCommitHorizontal,
  GitCompareArrows,
  CircleAlert,
  CircleCheck,
  CircleX,
  Play,
} from "lucide-react";
import type { repairCases, runRepair } from "../server/repair";
import { request, short } from "./ui";
import "./lab.css";
type Exercise = ReturnType<typeof repairCases>[number];
type Grade = NonNullable<Awaited<ReturnType<typeof runRepair>>>;

// Authored examples for an interactive verifier exercise. Buttons never send source.
const reviewed: Record<Exercise["id"], number[]> = {
  ride: [2, 1],
  posters: [0, 2],
  league: [1, 0],
};
export function Lab() {
  const [all, setAll] = useState<Exercise[]>([]);
  const [index, select] = useState(0);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  function load() {
    setLoading(true);
    setFailed(false);
    request<Exercise[]>("repairs")
      .then(setAll)
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }
  useEffect(load, []);
  if (failed)
    return (
      <div className="problem" role="alert">
        Could not validate the three histories.
        <button onClick={load}>Try again</button>
      </div>
    );
  if (loading)
    return (
      <div className="card inset" role="status">
        Loading verified Git history and Entire checkpoints…
      </div>
    );
  return (
    <section aria-label="Repair lab" className="lab">
      <div className="lab-menu">
        {all.map((c, i) => (
          <button
            key={c.id}
            aria-pressed={index === i}
            onClick={() => select(i)}
          >
            <FileCode2 />
            {c.title}
          </button>
        ))}
      </div>
      <ExerciseView key={index} item={all[index]} />
    </section>
  );
}
function ExerciseView({ item }: { item: Exercise }) {
  const [choices, pick] = useState([0, 0]);
  const [busy, begin] = useState(false);
  const [error, fail] = useState(false);
  const [result, show] = useState<Grade>();
  const change = (items: number[]) => {
    pick(items);
    show(undefined);
    fail(false);
  };
  async function run() {
    if (busy) return;
    begin(true);
    show(undefined);
    fail(false);
    try {
      const evidence = await request<Grade>("repair", {
        task: item.id,
        picks: choices,
      });
      if (evidence.checkpoint !== item.checkpoint || evidence.id !== item.id)
        throw Error("Exercise mismatch");
      show(evidence);
      const results = document.querySelector<HTMLElement>(".lab-results");
      if (results && getComputedStyle(results).getPropertyValue("--stacked"))
        requestAnimationFrame(() => results.scrollIntoView({ block: "start" }));
    } catch {
      fail(true);
    } finally {
      begin(false);
    }
  }
  return (
    <div className="lab-grid">
      <div className="card">
        <div className="card-head">
          <h2>
            <FileCode2 />
            {item.title}
          </h2>
          <small>2 modules</small>
        </div>
        <div className="inset">
          <p>{item.incident}</p>
          <details className="refs lab-proof">
            <summary>
              <GitCommitHorizontal />
              Reveal Entire decision
              <ChevronDown />
            </summary>
            <div className="inset">
              <p>{item.decision}</p>
              <small>
                Supplied policy recorded by Policy Clerk, a deterministic
                writer. The decision precedes both edit sites.
              </small>
              <dl>
                {Object.entries({
                  Checkpoint: item.checkpoint,
                  "Decision commit": item.commit,
                  "Source commit": item.editCommit,
                  "Transcript SHA-256": item.transcriptSha256,
                }).map(([name, value]) => (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>
                      <code>{value}</code>
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </details>
          <details className="refs">
            <summary>
              Inspect original source
              <ChevronDown />
            </summary>
            {Object.entries(item.sources).map(([file, content]) => (
              <div key={file} className="lab-file">
                <b>{file}</b>
                <pre tabIndex={0}>{content}</pre>
              </div>
            ))}
          </details>
          <fieldset disabled={busy}>
            <legend>Choose the two replacements</legend>
            {item.modules.map(({ file, before, options }, i) => (
              <label key={file}>
                {file}
                <code>{before}</code>
                <select
                  aria-label={file}
                  value={choices[i]}
                  onChange={(e) =>
                    change(
                      choices.map((n, k) =>
                        k === i ? Number(e.target.value) : n,
                      ),
                    )
                  }
                >
                  {options.map((option, j) => (
                    <option key={option} value={j}>
                      {option}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <div className="lab-actions">
              <button onClick={() => change([0, 0])}>Reset</button>
              <button onClick={() => change(reviewed[item.id])}>
                Use reviewed edits
              </button>
              <button className="primary" onClick={run}>
                <Play />
                {busy ? "Running…" : "Test patch"}
              </button>
            </div>
          </fieldset>
          <small>
            {import.meta.env.MODE === "pages"
              ? "Recheck recorded Git diffs and execution results for 27 edit pairs. The local app runs fresh Git checkouts."
              : "Only the listed statements can run. Git applies both changes in a temporary repository. No merge or network access."}
          </small>
        </div>
      </div>
      <div className="card lab-results">
        <div className="card-head">
          <h2>
            <GitCompareArrows />
            Independent checks
          </h2>
          {result && <code>{short(result.hash)}</code>}
        </div>
        <div className="inset">
          {error ? (
            <div role="alert" className="problem">
              <CircleAlert />
              {import.meta.env.MODE === "pages"
                ? "Could not verify that edit pair. Refresh and try again."
                : "The patch could not run. Check the local Git and Node installation."}
            </div>
          ) : !result ? (
            <div role="status" className="lab-empty">
              <GitCompareArrows />
              <h3>
                {busy ? "Checking both edits…" : "Will this repair pass?"}
              </h3>
              <p>
                Test the initial choices, then open the historical decision and
                try again. Four held-out cases check the actual output.
              </p>
            </div>
          ) : (
            <>
              <h3 role="status" className={result.passed ? "good" : "bad"}>
                {result.passed ? "Passed" : "Failed"} ·{" "}
                {result.checks.filter((c) => c.passed).length} of 4 checks
                passed
              </h3>
              <p>
                {result.passed
                  ? "Both changes together preserve the recorded behavior in all four cases."
                  : "Both files ran without an exception. The observed results still differ from the contract."}
              </p>
              {result.checks.map((c, i) => (
                <details className="testrow" key={i}>
                  <summary>
                    {c.passed ? (
                      <CircleCheck aria-label="Passed" className="good" />
                    ) : (
                      <CircleX aria-label="Failed" className="bad" />
                    )}
                    {c.name}
                    <ChevronRight />
                  </summary>
                  <dl>
                    <dt>Expected</dt>
                    <dd>
                      <code>{c.expected}</code>
                    </dd>
                    <dt>Observed</dt>
                    <dd>
                      <code>{c.actual}</code>
                    </dd>
                  </dl>
                </details>
              ))}
              <details open className="refs lab-file">
                <summary>
                  {import.meta.env.MODE === "pages"
                    ? "Recorded Git diff"
                    : "Executed Git diff"}
                  <ChevronDown />
                </summary>
                <pre tabIndex={0}>
                  {result.diff.split("\n").map((s, i) => (
                    <span
                      key={i}
                      className={
                        s.startsWith("+")
                          ? "good"
                          : s.startsWith("-")
                            ? "bad"
                            : ""
                      }
                    >
                      {s + "\n"}
                    </span>
                  ))}
                </pre>
                <small>Diff SHA-256</small>
                <code>{result.hash}</code>
              </details>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
