import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Check,
  X,
  ShieldCheck,
  RotateCcw,
  GitCommitHorizontal,
  FileCode2,
  SlidersHorizontal,
} from "lucide-react";
import { tasks as routes } from "../experiments/tasks";
import { tasks as modules } from "../code-study/tasks";
import type { flash } from "../server/flash";
import { request, short, stamp } from "./ui";
import "./flash.css";

type Study = ReturnType<typeof flash>;
type Row = Study["report"]["rows"][number];
type Panel = Study["report"]["panels"]["routes"];
const titles = Object.fromEntries([
  ...routes.map((t) => [t.id, t.title]),
  ...Object.entries(modules).map(([id, t]) => [id, t.title]),
]);
const groups = [
  ["routes", "Route repairs", SlidersHorizontal],
  ["modules", "Two-file repairs", FileCode2],
] as const;
const tabs = ["Checks", "Patches", "Prompts", "Replies"] as const;
const histories = import.meta.glob<{ checkpoint: string }>(
  "../code-study/history/*/proof.json",
  { eager: true, import: "default" },
);
import order from "../docs/provenance/decision.json";

function Result({ row }: { row: Row }) {
  return (
    <span className={"flash-result " + (row.passed ? "pass" : "miss")}>
      {row.passed ? <Check /> : <X />}
      {row.invalid ? "No patch" : row.passed ? "Pass" : "Fail"}
    </span>
  );
}

function Summary({
  name,
  panel,
  icon: Icon,
}: {
  name: string;
  panel: Panel;
  icon: typeof FileCode2;
}) {
  return (
    <div className="flash-summary card">
      <div>
        <h2>
          <Icon />
          {name}
        </h2>
        <small>
          {panel.gains} gains · {panel.losses} losses · p = {panel.signP}
        </small>
      </div>
      {(["without", "with"] as const).map((side) => (
        <div key={side} className={side}>
          <small>
            {side === "with" ? "With decision" : "Without decision"}
          </small>
          <strong>
            {panel[side]}
            <span> / {panel.complete}</span>
          </strong>
          <div className="flash-bar" aria-hidden="true">
            {panel.pairs.map((pair) => (
              <i
                key={pair.task}
                className={
                  pair[side === "with" ? "withMemory" : "withoutMemory"]
                    ? "filled"
                    : ""
                }
              />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

const show = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v));
function Checks({ a, b }: { a: Row; b: Row }) {
  const checks = a.checks.length ? a.checks : b.checks;
  return (
    <div className="flash-checks">
      {[a, b].some((r) => r.invalid) && (
        <p className="flash-empty">
          No patch on attempt 5. Vibe blocked a file read and the single turn
          ended. This counts as a failed attempt.
        </p>
      )}
      {checks.map((test, i) => {
        const first = a.checks[i],
          second = b.checks[i];
        return (
          <details key={test.name} open={i === 0}>
            <summary>
              <ChevronRight />
              {test.name}
              <span className="flash-icons">
                {[first, second].map((c, j) =>
                  c?.passed ? (
                    <Check key={j} aria-label="Passed" />
                  ) : (
                    <X key={j} aria-label={c ? "Failed" : "No patch"} />
                  ),
                )}
              </span>
            </summary>
            <dl>
              {[
                ["Expected", test.expected],
                ["Without decision", first?.actual],
                ["With decision", second?.actual],
              ].map(([k, v], j) => (
                <div
                  key={String(k)}
                  className={
                    j === 0
                      ? ""
                      : [first, second][j - 1]?.passed
                        ? "pass"
                        : "miss"
                  }
                >
                  <dt>{String(k)}</dt>
                  <dd>
                    {v !== undefined ? <code>{show(v)}</code> : "No patch"}
                  </dd>
                </div>
              ))}
            </dl>
          </details>
        );
      })}
    </div>
  );
}

function Detail({
  data,
  pair,
  lab,
  exit,
}: {
  data: Study;
  pair: Row[];
  lab: () => void;
  exit: () => void;
}) {
  const [tab, setTab] = useState<(typeof tabs)[number]>("Checks");
  const [a, b] = pair;
  const { task } = a;
  const prompt = data.protocol.calls[b.index - 1].messages[1].content;
  const [issue, decision] = prompt.split("\nRecorded decision: ");
  const checkpoint =
    task === "confirm"
      ? order.checkpoint
      : histories["../code-study/history/" + task + "/proof.json"]?.checkpoint;
  return (
    <section
      className="flash-detail card"
      tabIndex={-1}
      aria-label="Selected incident"
    >
      <div className="card-head">
        <h2>{titles[task]}</h2>
        <small>
          Calls {Math.min(a.index, b.index)} & {Math.max(a.index, b.index)}
        </small>
      </div>
      <div className="flash-inset">
        <p>{issue.split("\n")[0].replace(/^Incident: /, "")}</p>
        <div className="flash-rule">
          <strong>
            <GitCommitHorizontal />
            {checkpoint ? "Entire checkpoint" : "Authored decision"}
            {checkpoint && <code>{checkpoint}</code>}
          </strong>
          {decision}
        </div>
        <div className="flash-tabs" role="group" aria-label="Evidence">
          {tabs.map((name) => (
            <button
              key={name}
              aria-pressed={tab === name}
              onClick={() => setTab(name)}
            >
              {name}
            </button>
          ))}
        </div>
        {tab === "Checks" ? (
          <Checks a={a} b={b} />
        ) : (
          pair.map((row, i) => {
            const call = data.calls[row.index - 1];
            const messages = data.protocol.calls[row.index - 1].messages;
            return (
              <div key={row.index} className="flash-output">
                <div>
                  <b>
                    {i ? "With" : "Without"} decision · Call {row.index}
                  </b>
                  <Result row={row} />
                </div>
                {tab === "Prompts" ? (
                  messages.map((m) => (
                    <div key={m.role}>
                      <small>{m.role}</small>
                      <pre>{m.content}</pre>
                    </div>
                  ))
                ) : tab === "Replies" ? (
                  <>
                    <pre>
                      {call.content ||
                        "No patch · File read denied at the turn limit"}
                    </pre>
                    <small>
                      {stamp(call.startedAt)} ·{" "}
                      {call.usage.total_tokens.toLocaleString("en-US")} tokens ·{" "}
                      {call.finish}
                    </small>
                    <small>
                      Response SHA-256 <code>{call.responseHash}</code>
                    </small>
                  </>
                ) : row.diff ? (
                  <>
                    {row.panel === "modules" && (
                      <pre className="flash-edits">
                        {row.diff
                          .split("\n")
                          .filter(
                            (line) =>
                              line.startsWith("+++ b/") ||
                              line.startsWith("+ "),
                          )
                          .map((line, n) => (
                            <span
                              className={line.startsWith("+ ") ? "pass" : ""}
                              key={n}
                            >
                              {line.startsWith("+++ b/") ? line.slice(6) : line}
                              {"\n"}
                            </span>
                          ))}
                      </pre>
                    )}
                    <details
                      className="flash-full"
                      open={row.panel === "routes"}
                    >
                      <summary>Full Git diff</summary>
                      <pre>
                        {row.diff.split("\n").map((line, n) => (
                          <span
                            key={n}
                            className={
                              line.startsWith("+")
                                ? "pass"
                                : line.startsWith("-")
                                  ? "miss"
                                  : ""
                            }
                          >
                            {line}
                            {"\n"}
                          </span>
                        ))}
                      </pre>
                    </details>
                  </>
                ) : (
                  <p className="flash-empty">No patch returned.</p>
                )}
              </div>
            );
          })
        )}
        {a.panel === "modules" && (
          <button className="plain" onClick={lab}>
            Try the repair lab <ArrowRight />
          </button>
        )}
        {task === "confirm" && (
          <button className="plain" onClick={exit}>
            Review order incident <ArrowRight />
          </button>
        )}
      </div>
    </section>
  );
}

export function FlashStudy({
  nav,
  lab,
  exit,
}: {
  nav: ReactNode;
  lab: () => void;
  exit: () => void;
}) {
  const [data, setData] = useState<Study>();
  const [state, setState] = useState<
    "loading" | "checking" | "ready" | "verified" | "error"
  >("loading");
  const [id, select] = useState("renew");
  const list = useRef<HTMLDivElement>(null);
  async function refresh(verify: boolean) {
    setState(verify ? "checking" : "loading");
    try {
      const d = await request<Study>("flash", verify ? {} : undefined);
      setData(d);
      setState(verify ? "verified" : "ready");
    } catch {
      setData(undefined);
      setState("error");
    }
  }
  useEffect(() => {
    void refresh(false);
  }, []);
  const busy = state === "loading" || state === "checking";
  function pair(task: string) {
    return ["withoutMemory", "withMemory"].map((arm) =>
      data!.report.rows.find((row) => row.task === task && row.arm === arm)!,
    );
  }
  function pick(task: string) {
    select(task);
    requestAnimationFrame(() => {
      const detail = document.querySelector<HTMLElement>(".flash-detail");
      if (matchMedia("(max-width:950px)").matches) {
        detail?.focus({ preventScroll: true });
        detail?.scrollIntoView({ block: "start" });
      } else if (detail && detail.getBoundingClientRect().top < 0)
        detail.scrollIntoView({ block: "start" });
    });
  }
  return (
    <main className="wrap study flash-study">
      <div className="intro">
        <div>
          <h1>Does the decision change the repair?</h1>
          <p>
            Mistral 5 Flash · 22 saved cloud attempts · 11 synthetic incidents ·
            One turn each
          </p>
        </div>
        <div className="actions">
          <button onClick={exit}>
            <ArrowLeft /> Incident
          </button>
          <button
            className="primary"
            disabled={busy}
            onClick={() => refresh(true)}
          >
            {state === "verified" ? <ShieldCheck /> : <RotateCcw />}
            {state === "checking"
              ? "Rechecking…"
              : state === "verified"
                ? "22 attempts verified"
                : "Recheck 22 attempts"}
          </button>
        </div>
      </div>
      {nav}
      <div role="status" className={state === "error" ? "problem" : "sr"}>
        {state === "error"
          ? "Saved study could not be verified. Restore the original evidence and recheck."
          : state === "verified"
            ? "All 22 first attempts verified offline."
            : busy
              ? "Checking study evidence…"
              : "Study loaded."}
      </div>
      {data && (
        <>
          <div className="flash-totals">
            {groups.map(([panel, name, icon]) => (
              <Summary
                key={panel}
                panel={data.report.panels[panel]}
                name={name}
                icon={icon}
              />
            ))}
          </div>
          <div className="flash-grid">
            <section className="card" aria-label="Matched incidents" ref={list}>
              {groups.map(([panel, title]) => (
                <div key={panel}>
                  <div className="flash-line flash-head">
                    <strong>{title}</strong>
                    <span>Without</span>
                    <span>With</span>
                  </div>
                  {data.report.panels[panel].pairs.map(({ task }) => (
                    <button
                      key={task}
                      aria-pressed={task === id}
                      className="flash-line flash-row"
                      onClick={() => pick(task)}
                    >
                      <span>{titles[task]}</span>
                      {pair(task).map((r) => (
                        <Result key={r.index} row={r} />
                      ))}
                      <ChevronRight />
                    </button>
                  ))}
                </div>
              ))}
            </section>
            <div className="flash-right">
              <Detail
                key={id}
                data={data}
                pair={pair(id)}
                exit={exit}
                lab={() => {
                  lab();
                  window.scrollTo(0, 0);
                }}
              />
              <button
                className="flash-back"
                onClick={() => {
                  list.current
                    ?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')
                    ?.focus();
                  list.current?.scrollIntoView();
                }}
              >
                Back to incidents
              </button>
            </div>
          </div>
          <div className="flash-notes">
            <h2>What the comparison measures</h2>
            <p>
              Each pair used the same incident. Only the recorded decision
              changed. The model received the rule directly. This tests whether
              the rule helped on these selected tasks. It does not test
              retrieval or establish a general effect.
            </p>
            <p>
              Each patch had to pass every business check. Call 5 attempted a
              blocked read and produced no patch. It counts as a failure. The
              two-sided exact sign test compares changed outcomes within each
              panel.
            </p>
            <small>
              Vibe 3.2.9 · {data.report.observedModels[0]} · Temperature 1 · No
              tool executed · Plan {short(data.report.planHash)} · Rechecks use
              saved replies offline.
            </small>
          </div>
        </>
      )}
    </main>
  );
}
