import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  CircleX,
  GitPullRequest,
  FileCheck2,
  GitCommitHorizontal,
  History,
  PackageOpen,
  PackageCheck,
  MonitorCheck,
  AlertCircle,
  BookOpenCheck,
  CirclePlay,
  X,
} from "lucide-react";
import routing from "../landing/route.svg";
import { label } from "../ui";
import film from "../../docs/v4/film/evidence.json";
import {
  type History as Ledger,
  type Result,
  type Check,
} from "../../shared/model";
import { sampleRepo } from "../../shared/pr";
import {
  verifyExample,
  publication,
  source,
  policyUrl,
  ci,
  jobUrl,
  revisions,
  observations,
  type RecordedCase,
} from "./recording";
import { date, short, External } from "./App";
import { orderChecks } from "./Rules";

const origin = "https://github.com/" + sampleRepo;
const doc = origin + "/blob/" + publication + "/docs/";

function Walkthrough() {
  const base = import.meta.env.BASE_URL;
  const dialog = useRef<HTMLDialogElement>(null);
  const [playing, play] = useState(false);
  return (
    <div className="fw-illustration">
      <img
        className="fw-routing"
        src={routing}
        alt="One order can produce a single shipment or an unwanted duplicate."
        width="720"
        height="528"
      />
      <button
        className="fw-watch"
        aria-haspopup="dialog"
        onClick={() => {
          dialog.current?.showModal();
          play(true);
        }}
      >
        <CirclePlay aria-hidden />
        Watch demo <span>{import.meta.env.DEMO_DURATION}</span>
      </button>
      <dialog
        className="fw-film"
        ref={dialog}
        aria-labelledby="fw-film-title"
        onClose={() => play(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
      >
        <div className="modal-head">
          <h2 id="fw-film-title">One order, two fixes</h2>
          <button
            className="icon"
            aria-label="Close demo"
            onClick={() => dialog.current?.close()}
          >
            <X aria-hidden />
          </button>
        </div>
        {playing && (
          <video
            controls
            autoPlay
            playsInline
            aria-label="Decision Firewall demo with English captions"
            src={base + "demo.mp4"}
            poster={base + "demo-cover.png"}
          >
            <track
              kind="captions"
              label="English"
              srcLang="en"
              src={base + "demo.vtt"}
              default={!import.meta.env.DEMO_BURNED_CAPTIONS}
            />
          </video>
        )}
        <div className="fw-film-links">
          <a href={base + "demo.srt"} download>
            English subtitles (.srt)
          </a>
          {import.meta.env.DEMO_YOUTUBE && (
            <External url={import.meta.env.DEMO_YOUTUBE}>YouTube</External>
          )}
        </div>
      </dialog>
    </div>
  );
}

export function Start({ hosted }: { hosted: boolean }) {
  return (
    <div className="fw-start">
      <section className="fw-hero">
        <div>
          <span className="fw-eyebrow">
            <GitPullRequest />
            Pull request review
          </span>
          <h1>
            Both return 200.
            <br />
            <em>One ships twice.</em>
          </h1>
          <p>
            Turn past decisions into pull request checks. See how two patches
            stop the same error, but only one keeps a customer’s order from
            shipping twice.
          </p>
          <div className="fw-actions">
            <a className="fw-cta" href="#example">
              Review order example <ArrowRight />
            </a>
            <a href="#github/connect">
              {hosted ? "Set up locally" : "Connect GitHub"}
            </a>
          </div>
          <small>Recorded example · No sign-in or API keys</small>
        </div>
        <Walkthrough />
      </section>
      <section className="fw-flow" aria-label="Review workflow">
        <div>
          <History />
          <h2>Find a decision</h2>
          <p>
            Look up the original rule in Git history or an Entire checkpoint.
          </p>
        </div>
        <div>
          <FileCheck2 />
          <h2>Confirm the checks</h2>
          <p>
            A reviewer decides what must hold, down to the receipt ID and
            shipment count.
          </p>
        </div>
        <div>
          <GitPullRequest />
          <h2>Compare revisions</h2>
          <p>See which change preserves the rule and which one needs work.</p>
        </div>
      </section>
    </div>
  );
}

export function Setup() {
  return (
    <section className="fw-card fw-pad fw-setup">
      <h1>Review a public repository</h1>
      <p>
        This preview runs the order example in your browser. GitHub review needs
        the local app to read public history and save your approvals on your
        computer.
      </p>
      <p>
        With Git, npm and Node 24.14 or later in the 24.x series installed, run
        these commands in a terminal.
      </p>
      <pre>
        git clone {origin}.git{"\n"}cd decision-firewall{"\n"}
        npm ci --no-audit --no-fund --ignore-scripts{"\n"}npm run firewall
      </pre>
      <p>
        Open <code>http://127.0.0.1:4318/#github/connect</code> and enter a
        public repository URL.
      </p>
      <div className="fw-actions">
        <a href="#example">Back to the example</a>
        <External url={origin}>Public repository</External>
      </div>
    </section>
  );
}

function RuleView({ contract: c, run }: RecordedCase) {
  const { decision: d } = c;
  return (
    <>
      <div className="fw-heading">
        <div>
          <span className="fw-eyebrow">
            <BookOpenCheck />
            Recorded rule · v{c.version}
          </span>
          <h1>{d.title}</h1>
          <p>
            After a lost response, a customer can safely retry the same order.
          </p>
        </div>
        <a className="fw-cta" href="#example">
          Compare both fixes <ArrowRight />
        </a>
      </div>
      <div className="fw-grid">
        <section className="fw-card">
          <div className="fw-pad">
            <h2>Original decision</h2>
            <blockquote>{d.rationale}</blockquote>
            <External url={source}>
              decision.json · line 4 · {short(publication)}
            </External>
          </div>
          <h2 className="fw-rule-title">Approved checks</h2>
          <ol className="fw-checks">
            {orderChecks.map((text, i) => (
              <li key={text}>
                <span>{i + 1}</span>
                {text}
              </li>
            ))}
          </ol>
          <div className="fw-pad">
            <h3>Supporting trace</h3>
            <p>
              The recorded replay also requires{" "}
              <code>{c.expectations.lookupSpan}</code> followed by{" "}
              <code>{c.expectations.requiredSpan}</code> without errors. If the
              trace is missing, those three checks alone cannot verify the
              repair.
            </p>
          </div>
        </section>
        <aside className="fw-card fw-pad fw-ledger">
          <h2>Rule history</h2>
          <h3>Entire checkpoint</h3>
          <code>{d.checkpoint}</code>
          <p>
            Recorded in <code>{d.proof?.decisionPath}</code> before the change
            to <code>{d.proof?.editPath}</code>.
          </p>
          <External url={doc + "provenance/README.md"}>
            Source history · {short(d.proof!.commit)}
          </External>
          <hr />
          <h3>Convex record · v{c.version}</h3>
          <p>
            {c.reviewer} · {date(c.approvedAt)}
          </p>
          <p>This approval covers the recorded synthetic replay.</p>
          <details>
            <summary>Version and run IDs</summary>
            <p>Rule SHA-256</p>
            <code>{c.hash}</code>
            <p>Replay SHA-256</p>
            <code>{run.hash}</code>
          </details>
          <External url={doc + "v4/film/evidence.json"}>
            Recorded evidence
          </External>
          <hr />
          <h3>GitHub policy · v{ci.version}</h3>
          <p>{ci.reviewer} · PR #1</p>
          <p>
            This separate approval covers three checks on the synthetic order
            handler.
          </p>
          <External url={policyUrl}>
            Policy · {ci.policyId.slice(0, 12)}
          </External>
        </aside>
      </div>
    </>
  );
}

function Trace({ result }: { result: Result }) {
  const o = result.observation,
    t = o.trace;
  const patch = o.proposal!;
  return (
    <section>
      <h3>
        {label[o.variant]} · HTTP {o.retry.status}
      </h3>
      <p>
        {t.spans.map((s) => s.name).join(" → ")} · {t.errors.length}{" "}
        {t.errors.length === 1 ? "error" : "errors"}
      </p>
      <p>Shipments · {o.shipments.map((s) => s.id).join(", ")}</p>
      <p>
        Trace <code>{t.id}</code>
      </p>
      {t.errors.map((e) => (
        <p key={e.eventId}>
          Event <code>{e.eventId}</code> · {e.type}
        </p>
      ))}
      {o.variant !== "broken" && (
        <>
          <p>
            Handler SHA-256 <code>{patch.resultHash}</code>
          </p>
          <pre tabIndex={0} aria-label={label[o.variant] + " diff"}>
            {patch.diff.split("\n").map((line, i) => (
              <span
                key={i}
                className={
                  line.startsWith("+")
                    ? "fw-added"
                    : line.startsWith("-")
                      ? "fw-removed"
                      : undefined
                }
              >
                {line}
                {"\n"}
              </span>
            ))}
          </pre>
        </>
      )}
    </section>
  );
}

function Outcome({ result }: { result: Result }) {
  const status = result.verdict;
  return (
    <span
      className={
        "fw-badge " +
        (status === "verified"
          ? "passed"
          : status === "failed"
            ? "failed"
            : "incomplete")
      }
    >
      {status === "verified" ? (
        <>
          <CheckCircle2 />
          Checks passed
        </>
      ) : status === "failed" ? (
        <>
          <CircleX />
          Changes needed
        </>
      ) : (
        <>
          <AlertCircle />
          Incomplete
        </>
      )}
    </span>
  );
}
function Value({ check }: { check: Check }) {
  return (
    <td className={check.passed ? "fw-pass" : "fw-fail"}>
      <span className="fw-value">
        {check.passed ? (
          <CheckCircle2 aria-label="Passed" role="img" />
        ) : (
          <CircleX aria-label="Failed" role="img" />
        )}
        {check.actual}
      </span>
    </td>
  );
}
function Compare(data: RecordedCase) {
  const { original, quiet, fixed, contract: c } = data;
  const incident = original.observation;
  return (
    <>
      <div className="fw-heading">
        <div>
          <span className="fw-eyebrow">
            <GitPullRequest />
            Recorded comparison · Synthetic order {incident.orderId}
          </span>
          <h1>Fix order confirmation on retry</h1>
          <p>
            The first response was lost. Both patches stop the error, but the
            quiet patch ships the same order twice.
          </p>
        </div>
      </div>
      <div className="fw-grid fw-case">
        <div>
          <section className="fw-card fw-pair">
            <div className="fw-pad fw-between">
              <h2>{c.decision.title}</h2>
              <small>Rule v{c.version}</small>
            </div>
            <table aria-label="Order retry checks">
              <thead>
                <tr>
                  <th scope="col">Check</th>
                  {[quiet, fixed].map(({ observation: o }) => {
                    const r = revisions[o.variant as keyof typeof revisions];
                    return (
                      <th key={o.variant} scope="col">
                        <strong>{label[o.variant]}</strong>
                        <External url={origin + "/commit/" + r.head}>
                          <GitCommitHorizontal />
                          {short(r.head)}
                        </External>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {quiet.checks.map((check, i) => (
                  <tr key={check.id}>
                    <th scope="row">
                      {check.label}
                      <small>Expected {check.expected}</small>
                    </th>
                    <Value check={check} />
                    <Value check={fixed.checks[i]} />
                  </tr>
                ))}
                <tr>
                  <th scope="row">
                    Local replay<small>Convex record</small>
                  </th>
                  {[quiet, fixed].map((r) => (
                    <td key={r.observation.variant}>
                      <Outcome result={r} />
                    </td>
                  ))}
                </tr>
                <tr className="fw-ci-row">
                  <th scope="row">
                    GitHub Actions<small>PR #1 · Policy v{ci.version}</small>
                  </th>
                  {(["quiet", "fixed"] as const).map((k) => {
                    const job = revisions[k];
                    return (
                      <td
                        key={k}
                        className={
                          job.conclusion === "success" ? "fw-pass" : "fw-fail"
                        }
                      >
                        <External url={jobUrl(job)}>
                          {job.passed}/3 passed
                        </External>
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
            <div className="fw-explain">
              <div>
                <PackageOpen />
                <p>
                  <strong>Quiet patch</strong> skips the duplicate check and
                  creates another shipment.
                </p>
              </div>
              <div>
                <PackageCheck />
                <p>
                  <strong>Correct fix</strong> returns the saved receipt without
                  creating a shipment.
                </p>
              </div>
            </div>
          </section>
          <details className="fw-card fw-pad fw-traces">
            <summary>Trace and code</summary>
            <p>
              Recorded Sentry SDK spans and SQLite rows from one synthetic
              replay. The browser verifies the recording and recalculates each
              result.
            </p>
            {[original, quiet, fixed].map((r) => (
              <Trace key={r.observation.variant} result={r} />
            ))}
            <External
              url={
                origin +
                "/blob/dd2ad8f83d7fcd1af1a3cf2f3b23929311e6cc55/docs/sentry.md#verified-hosted-replay"
              }
            >
              Separate hosted Sentry test
            </External>
          </details>
        </div>
        <aside className="fw-card fw-pad fw-story">
          <h2>Review evidence</h2>
          <ol>
            <li>
              <AlertCircle />
              <h3>Sentry incident</h3>
              <p>
                {incident.trace.errors[0].type} · HTTP {incident.retry.status}
              </p>
              <small>
                Recorded SDK event · {short(incident.trace.errors[0].eventId)}
              </small>
            </li>
            <li>
              <History />
              <h3>Entire decision</h3>
              <p>
                A retry with the same key must reuse the receipt and ship once.
              </p>
              <External url={source}>Source · {short(publication)}</External>
            </li>
            <li>
              <FileCheck2 />
              <h3>Approved example rule</h3>
              <p>
                {c.reviewer} · v{c.version}
              </p>
              <small>Recorded in local Convex</small>
            </li>
          </ol>
          <a href="#example/rules" className="fw-cta">
            View rule <ArrowRight />
          </a>
          <hr />
          <h3>
            <External url={origin + "/pull/1"}>GitHub PR #1</External>
          </h3>
          <p>
            Recorded Actions jobs tested the same code under a separate{" "}
            <External url={policyUrl}>fixture policy v{ci.version}</External>.
          </p>
          {import.meta.env.MODE !== "pages" && (
            <a href="#github/pulls" className="fw-pr-link">
              Open PR review <ArrowRight />
            </a>
          )}
          <details className="fw-early">
            <summary>Earlier runs</summary>
            <p>
              The first two jobs ran before approval. Both collected evidence
              only.
            </p>
            <div className="fw-jobs">
              {(["quiet", "fixed"] as const).map((k) => (
                <External key={k} url={jobUrl(observations[k])}>
                  {label[k]}
                </External>
              ))}
            </div>
            <p>
              A later job could not load the policy from its base commit. It
              exited before checking the order.
            </p>
            <External url={origin + "/actions/runs/52648582682"}>
              Setup error · exit 128
            </External>
          </details>
        </aside>
      </div>
    </>
  );
}

export function Example({ rule }: { rule: boolean }) {
  const [data, set] = useState<RecordedCase>();
  const [failed, reject] = useState(false);
  useEffect(() => {
    let open = true;
    verifyExample(film as Ledger)
      .then((v) => {
        if (open) set(v);
      })
      .catch(() => {
        if (open) reject(true);
      });
    return () => {
      open = false;
    };
  }, []);
  if (failed)
    return (
      <div className="fw-alert" role="alert">
        The example could not be verified. No results are available.
        <button onClick={() => location.reload()}>Reload</button>
      </div>
    );
  if (!data)
    return (
      <p role="status">
        <MonitorCheck /> Checking recorded evidence…
      </p>
    );
  return rule ? <RuleView {...data} /> : <Compare {...data} />;
}
