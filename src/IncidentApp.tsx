import { useEffect, useState } from "react";

import {
  BookOpen,
  Route,
  History,
  Play,
  ScrollText,
  Download,
  FlaskConical,
  Layers,
  Database,
  ArrowLeft,
  CircleAlert,
  RotateCcw,
} from "lucide-react";
import type { Contract, Run, Variant, Workspace } from "../shared/model";
import { Comparison } from "./Comparison";
import { Evidence, Policy } from "./Evidence";
import { Guide, Review, Timeline } from "./Review";
import { reviewReplay, type Seed } from "./work-data";
import { download, replayHistory, label, request, short, stamp } from "./ui";

import { Trail, Patches, Incident } from "./Trail";
import { Study } from "./Study";

import "./v2.css";
import { GuideFlow } from "./GuideFlow";
import "./flow.css";

function PublicReference({
  workspace,
  run,
}: {
  workspace: Workspace;
  run?: Run;
}) {
  const reference = workspace.reference!;
  const recorded = reference.runs[0];
  const same = run?.results.every((r, i) => {
    const other = recorded.results[i];
    return (
      r.verdict === other.verdict &&
      r.observation.proposal?.hash === other.observation.proposal?.hash &&
      r.checks.every(
        (check, j) =>
          check.actual === other.checks[j].actual &&
          check.passed === other.checks[j].passed,
      )
    );
  });
  return (
    <section className="public-reference" aria-label="Published evidence">
      <div>
        <strong>Convex reference · {short(recorded.hash)}</strong>
        <p>
          {run
            ? same
              ? "Your browser replay matches the recorded checks and verdicts."
              : "Your browser replay differs from the recorded checks or verdicts."
            : "Review the original Convex export or run the three handlers in this tab."}{" "}
          Your approvals and traces stay in this tab.
        </p>
      </div>
      <div>
        <button onClick={() => download(reference, recorded)}>
          <Download /> Reference
        </button>
        <a
          href={import.meta.env.BASE_URL + "demo.mp4"}
          target="_blank"
          rel="noreferrer"
        >
          Watch demo
        </a>
        <a
          href="https://github.com/Xuefeng-Zhu/decision-firewall"
          target="_blank"
          rel="noreferrer"
        >
          GitHub
        </a>
      </div>
    </section>
  );
}

export default function IncidentApp({
  start,
}: {
  start: (seed: Seed) => void;
}) {
  const [workspace, setWorkspace] = useState<Workspace>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState<
    | "timeline"
    | "guide"
    | "guided"
    | "review"
    | "source"
    | "incident"
    | "patches"
    | Contract
    | undefined
  >(location.hash === "#guided" ? "guided" : undefined);
  const [inStudy, goStudy] = useState(location.hash === "#study");
  useEffect(() => {
    if (location.hash === "#guided")
      window.history.replaceState(null, "", "#incident");
    const update = () => {
      goStudy(location.hash === "#study");
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  const [saved, setSaved] = useState<Run>();
  const [active, setActive] = useState<Variant>("broken");
  const [message, setMessage] = useState("");
  const close = () => setModal(undefined);
  useEffect(() => {
    request<Workspace>("workspace")
      .then((data) => {
        const head = data.contracts.at(-1);
        if (data.runs.some((r) => r.contractHash === head?.hash))
          setActive("quiet");
        setWorkspace(data);
      })
      .catch((e) => setError(e.message));
  }, []);
  if (!workspace)
    return (
      <main role="status" className="loading">
        <img src={import.meta.env.BASE_URL + "mark.svg"} alt="" />
        {error ? (
          <>
            <p>{error}</p>
            <button onClick={() => location.reload()}>Refresh</button>
            <a href="#reviews">Back to reviews</a>
          </>
        ) : (
          "Loading review evidence…"
        )}
      </main>
    );
  const head = workspace.contracts.at(-1);
  const contract = saved
    ? workspace.contracts.find((c) => c.hash === saved.contractHash)
    : head;
  const run =
    saved ?? workspace.runs.findLast((r) => r.contractHash === head?.hash);
  const incident = run?.results[0].observation ?? workspace.incident;
  const result = run?.results.find((r) => r.observation.variant === active);
  const review = () => setModal(saved ? contract : "review");
  const select = (v: Variant) => {
    setActive(v);
    setMessage(label[v] + " selected");
    if (matchMedia("(max-width: 760px)").matches)
      requestAnimationFrame(() =>
        document
          .querySelector(".evidence")
          ?.scrollIntoView({ block: "nearest" }),
      );
  };
  const replay = async () => {
    if (busy) return;
    setError("");
    setBusy(true);
    setMessage("Replaying three implementations…");
    try {
      const data = await request<Workspace>("replay", { head: head?.hash });
      setWorkspace(data);
      setActive("quiet");
      setMessage("Replay complete. Inspecting the quiet patch.");
    } catch (e) {
      setError((e as Error).message);
      setMessage("");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <header>
        <div className="wrap bar">
          <a
            className="brand df-brand-home"
            href="#reviews"
            aria-label="Decision Firewall — Back to reviews"
          >
            <img src={import.meta.env.BASE_URL + "mark.svg"} alt="" />
            Decision Firewall
          </a>
          <nav className="pages" aria-label="Workspace">
            <a href="#incident" aria-current={!inStudy ? "page" : undefined}>
              <Layers />
              Incident review
            </a>
            <a href="#study" aria-current={inStudy ? "page" : undefined}>
              <FlaskConical />
              Memory study
            </a>
          </nav>
          <span className="engine">
            <i />
            {workspace.reference
              ? "Example workspace"
              : workspace.engine + " local"}
          </span>
          <button
            className="nav"
            disabled={busy}
            onClick={() => setModal("timeline")}
          >
            <History />
            History
          </button>
          <button
            className="nav help-link"
            aria-label="Guide"
            onClick={() => setModal("guide")}
          >
            <BookOpen />
            <span>Guide</span>
          </button>
        </div>
      </header>
      {inStudy ? (
        <Study
          exit={() => {
            location.hash = "incident";
          }}
        />
      ) : (
        <main className="wrap">
          <p className="sr" role="status">
            {message}
          </p>
          {saved && (
            <div className="archived">
              <button
                onClick={() => {
                  setSaved(undefined);
                  setActive(
                    workspace.runs.some((r) => r.contractHash === head?.hash)
                      ? "quiet"
                      : "broken",
                  );
                }}
              >
                <ArrowLeft />
                Latest
              </button>
              Viewing run {short(saved.hash)} · Contract v{contract?.version}
            </div>
          )}
          <div className="intro">
            <div>
              <h1>Order confirmation fails on retry</h1>
              <div className="subtitle">
                <span className="error-type">
                  <CircleAlert />
                  {incident.trace.errors[0]?.type}
                </span>
                <code>{incident.trace.transaction}</code>
              </div>
            </div>
            <div className="actions">
              {!saved && (
                <button
                  className="guide-entry"
                  disabled={busy}
                  onClick={() => setModal("guided")}
                >
                  <Route /> Guided review
                </button>
              )}
              {run && (
                <button
                  aria-label="Export evidence"
                  onClick={() => download(workspace, run)}
                >
                  <Download />
                  Export
                </button>
              )}
              {!saved &&
                (head ? (
                  <button className="primary" disabled={busy} onClick={replay}>
                    {busy ? <RotateCcw /> : <Play />}
                    {busy ? "Replaying…" : run ? "Replay again" : "Run replay"}
                  </button>
                ) : (
                  <button className="primary" onClick={review}>
                    <ScrollText />
                    Review contract
                  </button>
                ))}
            </div>
          </div>
          {error && (
            <div className="problem" role="alert">
              {error}
              <button onClick={() => location.reload()}>Refresh</button>
            </div>
          )}
          <Trail
            incident={incident}
            decision={contract?.decision ?? workspace.linked}
            contract={contract}
            source={() => setModal("source")}
            review={review}
            trace={() => setModal("incident")}
            patches={() => setModal("patches")}
            run={run}
          />
          <Comparison
            run={run}
            incident={incident}
            active={active}
            select={select}
          />
          <div className="bottom">
            <Evidence
              key={run?.id ?? "original"}
              incident={incident}
              result={result}
            />
            <Policy
              decision={contract?.decision ?? workspace.linked}
              contract={contract}
              review={review}
            />
          </div>
          {run && (
            <div className="df-bridge">
              <div>
                <strong>Use these observations in a new review</strong>
                <p>
                  Bring the three traces and order outcomes into an editable
                  contract. Your original replay stays unchanged.
                </p>
              </div>
              <button
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    start(await reviewReplay(replayHistory(workspace, run)));
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <Layers />
                Open in Reviews
              </button>
            </div>
          )}
          <footer>
            <span>
              <Database />
              Synthetic data ·{" "}
              {incident.trace.correlation?.intake
                ? "Development intake"
                : "Local SDK capture"}
            </span>
            {run && (
              <button className="plain" onClick={() => setModal("timeline")}>
                Run {short(run.hash)} · {stamp(run.performedAt)}
              </button>
            )}
          </footer>
          {workspace.reference && (
            <PublicReference workspace={workspace} run={run} />
          )}
        </main>
      )}
      {modal === "incident" && (
        <Incident
          preview={!run}
          incident={incident}
          close={close}
          source={() => setModal("source")}
        />
      )}
      {modal === "patches" && (
        <Patches
          proposals={workspace.proposals}
          run={run}
          active={active}
          close={close}
          review={review}
          canReplay={!!head && !busy}
          replay={() => {
            close();
            void replay();
          }}
        />
      )}
      {modal === "timeline" && (
        <Timeline
          workspace={workspace}
          close={close}
          showRun={(r) => {
            location.hash = "incident";
            setSaved(r);
            setActive("quiet");
            close();
            window.scrollTo(0, 0);
          }}
          review={setModal}
        />
      )}
      {modal === "guide" && <Guide workspace={workspace} close={close} />}
      {modal === "guided" && (
        <GuideFlow
          workspace={workspace}
          close={close}
          update={(data, variant) => {
            setWorkspace(data);
            setActive(variant);
            setError("");
            setMessage("");
          }}
        />
      )}
      {(modal === "review" ||
        modal === "source" ||
        typeof modal === "object") && (
        <Review
          workspace={workspace}
          close={close}
          showProof={modal === "source"}
          readOnly={
            typeof modal === "object" ? modal : saved ? contract : undefined
          }
          approved={(data) => {
            setWorkspace(data);
            setActive("broken");
            setMessage("Contract approved. Replay is available.");
            close();
          }}
        />
      )}
    </>
  );
}
