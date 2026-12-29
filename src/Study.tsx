import { FlashStudy } from "./FlashStudy";
import { Lab } from "./Lab";
import { CloudOff } from "lucide-react";
import { useState, useEffect } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CircleCheck,
  CircleX,
  ChevronRight,
  ListChecks,
  RotateCcw,
  FlaskConical,
  GitCommitHorizontal,
} from "lucide-react";
import type { study } from "../server/study";
import { request, short, stamp } from "./ui";
type Data = ReturnType<typeof study>;
type Row = Data["rows"][number];

function Scores({ value, max }: { value: number; max: number }) {
  return (
    <span className={"study-score " + (value === max ? "good" : "")}>
      <span aria-hidden="true" className="score-ticks">
        {Array.from({ length: max }, (_, i) => (
          <i key={i} className={i < value ? "filled" : ""} />
        ))}
      </span>
      {value}/{max}
    </span>
  );
}

function Pair({ r, open }: { r: Row; open: () => void }) {
  const [memory, setMemory] = useState(false);
  const prompt = r.prompts[memory ? 1 : 0];
  return (
    <aside className="card pair">
      <div className="card-head">
        <h2>
          <FlaskConical />
          {r.title}
        </h2>
        <code>{r.id}.json</code>
      </div>
      <div className="inset">
        <p>{r.incident}</p>
        <div className="source">
          <span className="meta">
            <GitCommitHorizontal />
            {r.id === "confirm" ? "Entire checkpoint" : "Authored decision"}
          </span>
          <p>{r.decision}</p>
          {r.id === "confirm" && (
            <button className="plain" onClick={open}>
              Review order incident
              <ArrowRight />
            </button>
          )}
        </div>
        <details className="refs input-review">
          <summary>
            Inspect model inputs
            <ChevronRight />
          </summary>
          <div className="patch-select">
            <button aria-pressed={!memory} onClick={() => setMemory(false)}>
              Without decision
            </button>
            <button aria-pressed={memory} onClick={() => setMemory(true)}>
              With decision
            </button>
          </div>
          <small>System</small>
          <p>{prompt.system}</p>
          <small>User</small>
          <pre>{prompt.user}</pre>
        </details>
        <h3>Generated merge patches</h3>
        {(["without", "with"] as const).map((side) => {
          const patch = r[(side + "Patch") as "withPatch" | "withoutPatch"];
          const ok = side === "with" ? r.withMemory : r.withoutMemory;
          return (
            <div className="generated" key={side}>
              <div>
                {side === "with" ? "With decision" : "Without decision"}
                {ok ? (
                  <span className="good">
                    <CircleCheck />
                    Passed
                  </span>
                ) : (
                  <span className="bad">
                    <CircleX />
                    Failed
                  </span>
                )}
              </div>
              <code>{patch}</code>
            </div>
          );
        })}
        <h3>Held-out checks</h3>
        {r.before.map((test, i) => (
          <details className="testrow" key={i}>
            <summary>
              {test.name}
              <span>
                {[test, r.after[i]].map((t, j) =>
                  t.passed ? (
                    <CircleCheck key={j} aria-label="Passed" className="good" />
                  ) : (
                    <CircleX key={j} aria-label="Failed" className="bad" />
                  ),
                )}
              </span>
              <ChevronRight />
            </summary>
            <dl>
              {Object.entries({
                Input: test.input,
                Expected: test.expected,
                Without: test.actual,
                With: r.after[i].actual,
              }).map(([label, obs]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>
                    <code>{JSON.stringify(obs)}</code>
                  </dd>
                </div>
              ))}
            </dl>
          </details>
        ))}
        <small>
          Columns show results without and with the decision, in that order.
        </small>
      </div>
    </aside>
  );
}

export function Study({ exit }: { exit: () => void }) {
  const [view, setView] = useState<"flash" | "saved" | "lab">("flash");
  const lab = view === "lab";
  const nav = (
    <nav className="study-switch" aria-label="Study views">
      <button aria-pressed={view === "flash"} onClick={() => setView("flash")}>
        Mistral 5 Flash
      </button>
      <button aria-pressed={view === "saved"} onClick={() => setView("saved")}>
        Saved model study
      </button>
      <button aria-pressed={lab} onClick={() => setView("lab")}>
        Multi-file repair lab
      </button>
    </nav>
  );
  const [data, set] = useState<Data>();
  const [id, select] = useState("confirm");
  const [audits, count] = useState(0);
  const [busy, start] = useState(true);
  const [error, fail] = useState(false);
  async function refresh() {
    start(true);
    fail(false);
    try {
      set(await request<Data>("study"));
      count((n) => n + 1);
    } catch {
      fail(true);
    } finally {
      start(false);
    }
  }
  useEffect(() => {
    if (view === "saved" && !data) void refresh();
  }, [view]);
  useEffect(() => {
    document.title = "Decision Firewall · Memory study";
    return () => {
      document.title = "Decision Firewall · Incident review";
    };
  }, []);
  if (view === "flash")
    return <FlashStudy nav={nav} exit={exit} lab={() => setView("lab")} />;
  const row = data?.rows.find((r) => r.id === id);
  return (
    <main className="wrap study">
      <div className="intro">
        <div>
          <h1>{lab ? "Repair two modules" : "Does decision memory help?"}</h1>
          <p>
            {lab
              ? "Try three synthetic incidents with recorded Entire decisions. These are manual exercises."
              : "Saved v2 study · Qwen2.5 0.5B · Eight synthetic incidents · One attempt per condition"}
          </p>
        </div>
        <div className="actions">
          <button onClick={exit}>
            <ArrowLeft />
            Incident
          </button>
          {!lab && (
            <button className="primary" disabled={busy} onClick={refresh}>
              <RotateCcw />
              {busy
                ? "Checking…"
                : audits > 1
                  ? "Records verified"
                  : "Verify records"}
            </button>
          )}
        </div>
      </div>
      {nav}
      {lab ? (
        <Lab />
      ) : (
        <>
          <div className="cloud-note">
            <CloudOff />
            <span>
              <b>DeepSeek V4.1 Flash 1214 unavailable.</b> OpenCode returned
              HTTP 429 on the free-tier preflight. No DeepSeek trials ran. The
              results below replay previously saved Qwen replies.
            </span>
          </div>
          {error ? (
            <p className="problem" role="alert">
              The recorded experiment could not be verified. Check the local
              audit files.
            </p>
          ) : (
            data &&
            row && (
              <>
                <div className="card study-heading">
                  <div className="metric">
                    <span>Without decision</span>
                    <strong>
                      {data.withoutMemory}
                      <small> / {data.tasks}</small>
                    </strong>
                    <small>
                      {data.withoutChecks} of {data.totalChecks} checks passed
                    </small>
                  </div>
                  <div className="metric with">
                    <span>With decision</span>
                    <strong>
                      {data.withMemory}
                      <small> / {data.tasks}</small>
                    </strong>
                    <small>
                      {data.withChecks} of {data.totalChecks} checks passed
                    </small>
                  </div>
                  <div className="finding">
                    <h3>
                      {data.gained} gains · {data.lost} losses · {data.neither}{" "}
                      failed both
                    </h3>
                    <p>
                      Passing requires every check. The model issued a new
                      receipt in both order retries. This small, selected sample
                      cannot establish a general benefit.
                    </p>
                    <small>
                      Exact paired sign test · two-sided p = {data.signP}
                    </small>
                  </div>
                </div>
                <div className="study-grid">
                  <div>
                    <section className="card pairs">
                      <div className="card-head">
                        <h2>
                          <ListChecks />
                          Matched incidents
                        </h2>
                        <small>Checks passed</small>
                      </div>
                      <div className="study-row heading">
                        <span>Incident</span>
                        <span>Without</span>
                        <span>With</span>
                      </div>
                      {data.rows.map((r) => (
                        <button
                          key={r.id}
                          className="study-row"
                          aria-pressed={r.id === id}
                          onClick={() => {
                            select(r.id);
                            if (matchMedia("(max-width: 980px)").matches)
                              requestAnimationFrame(() =>
                                document
                                  .querySelector(".pair")
                                  ?.scrollIntoView({ block: "start" }),
                              );
                          }}
                        >
                          <span>{r.title}</span>
                          <Scores value={r.withoutPassed} max={r.checks} />
                          <Scores value={r.withPassed} max={r.checks} />
                          <ChevronRight />
                        </button>
                      ))}
                    </section>
                    <section className="study-notes">
                      <h3>What changed between runs?</h3>
                      <p>
                        Only the decision text in the prompt. Both arms used{" "}
                        {data.model}, the same incident and file, a 130-token
                        output limit, seed 1042, temperature zero and no tools.
                        The model edited constrained JSON route settings. The
                        Git repairs in incident review are separate, authored
                        proposals.
                      </p>
                      <p>
                        The order rule came from Entire. Seven other rules were
                        written for this exercise. Verification regrades
                        recorded replies offline and checks saved diffs, inputs
                        and outcomes.
                      </p>
                      <div className="meta" role="status">
                        <CircleCheck />
                        {busy ? "Checking…" : "Regraded 16 replies"} · Plan{" "}
                        {short(data.plan)}
                      </div>
                      <small>{stamp(data.startedAt)}</small>
                    </section>
                  </div>
                  <Pair key={row.id} r={row} open={exit} />
                </div>
              </>
            )
          )}
        </>
      )}
    </main>
  );
}
