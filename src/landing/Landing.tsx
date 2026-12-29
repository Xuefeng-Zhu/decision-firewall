import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CircleCheck,
  CircleX,
  GitPullRequest,
  LockKeyhole,
  Menu,
  Play,
  X,
  FileCheck2,
  PackageCheck,
  GitBranch,
} from "lucide-react";
import type { History } from "../../shared/model";
import { evaluate } from "../../shared/verify";
import film from "../../docs/v4/film/evidence.json";
import routing from "./route.svg";
import sentry from "./sentry-lockup.svg";
import entire from "./entire-lockup.svg";
import convex from "./convex-lockup.svg";
import workos from "./workos-lockup.svg";
import "./landing.css";

const repo = "https://github.com/Xuefeng-Zhu/decision-firewall";
const base = import.meta.env.BASE_URL;
const partners = [
  ["Sentry", sentry, repo + "/blob/main/docs/sentry.md"],
  ["Entire", entire, repo + "/tree/main/docs/provenance"],
  ["Convex", convex, repo + "/blob/main/docs/convex.md"],
  ["WorkOS", workos, repo + "/blob/main/docs/cloud-auth.md"],
];

function Wordmark() {
  return (
    <a href="#home" className="lp-logo" onClick={() => window.scrollTo(0, 0)}>
      <img src={base + "mark.svg"} alt="" width="34" height="36" />
      Decision Firewall
    </a>
  );
}

function Nav() {
  const [expanded, show] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const section = (id: string) => {
    show(false);
    const target = document.getElementById(id);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  };
  return (
    <header
      className="lp-header"
      onKeyDown={(e) => {
        if (e.key === "Escape" && expanded) {
          show(false);
          trigger.current?.focus();
        }
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) show(false);
      }}
    >
      <div className="lp-width lp-bar">
        <Wordmark />
        <button
          className="lp-menu"
          aria-label="Menu"
          ref={trigger}
          aria-expanded={expanded}
          aria-controls="home-navigation"
          onClick={() => show(!expanded)}
        >
          {expanded ? <X /> : <Menu />}
        </button>
        <nav
          aria-label="Main"
          id="home-navigation"
          className={expanded ? "is-expanded" : ""}
        >
          <button onClick={() => section("how-it-works")}>How it works</button>
          <button onClick={() => section("research")}>Research</button>
          <a href="#guide">Docs</a>
          <a href={repo} target="_blank" rel="noreferrer">
            GitHub
            <ArrowUpRight />
          </a>
        </nav>
        <a className="lp-btn lp-launch" href="#reviews">
          Launch app
          <ArrowUpRight />
        </a>
      </div>
    </header>
  );
}

function Demo({ close }: { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog
      className="lp-film"
      aria-label="Decision Firewall demo"
      ref={dialog}
      onCancel={close}
      onClick={(e) => {
        if (e.target === dialog.current) close();
      }}
    >
      <div>
        <div className="lp-film-top">
          <strong>Decision Firewall</strong>
          <a
            target="_blank"
            rel="noreferrer"
            href="https://youtu.be/A-WxZ7Lu1vY"
          >
            YouTube <ArrowUpRight />
          </a>
          <button onClick={close} aria-label="Close demo">
            <X />
          </button>
        </div>
        <video
          controls
          autoPlay
          playsInline
          aria-label="One order, two shipments"
          src={
            import.meta.env.DEV
              ? "/docs/v4/film/decision-firewall.mp4"
              : base + "demo.mp4"
          }
        >
          <track
            kind="captions"
            label="English"
            srcLang="en"
            src={base + "demo.vtt"}
            default
          />
        </video>
      </div>
    </dialog>
  );
}

function Hero() {
  const [playing, play] = useState(false);
  return (
    <>
      <section className="lp-hero" aria-labelledby="lp-title">
        <div className="lp-width lp-main">
          <div className="lp-intro">
            <div className="lp-label">
              <GitPullRequest />
              Incident verification
            </div>
            <h1 id="lp-title">
              The alert is gone.
              <br />
              <span>Is the bug fixed?</span>
            </h1>
            <p>
              Turn past design decisions into checks you can run against a
              patch. Decision Firewall catches fixes that silence errors but
              still break business rules.
            </p>
            <div className="lp-actions">
              <a className="lp-btn lp-primary" href="#reviews">
                Open workspace <ArrowRight />
              </a>
              <button
                className="lp-btn lp-watch"
                onClick={() => play(true)}
                aria-haspopup="dialog"
              >
                <Play /> Watch demo <span>1:40</span>
              </button>
            </div>
            <div className="lp-privacy">
              <LockKeyhole />
              Runs in your browser <i /> No account required
            </div>
          </div>
          <img
            src={routing}
            width="720"
            height="528"
            className="lp-route"
            fetchPriority="high"
            alt="A shipment check accepts a single parcel and rejects two parcels for the same order."
          />
        </div>
      </section>
      <div className="lp-integrations">
        <div className="lp-width lp-logos">
          <span>Built with</span>
          {partners.map(([name, image, href]) => (
            <a
              href={href}
              key={name}
              target="_blank"
              rel="noreferrer"
              aria-label={name + " integration notes"}
            >
              <img
                className={"lp-" + name.toLowerCase()}
                alt={name}
                src={image}
              />
            </a>
          ))}
        </div>
      </div>
      {playing && <Demo close={() => play(false)} />}
    </>
  );
}

// Recompute from the same synthetic observations verified at Pages build time.
const { contracts, runs } = film as History;
const patches = runs[0].results
  .slice(1)
  .map(({ observation }) => evaluate(observation, contracts[0].expectations));

function Comparison() {
  const [patch, select] = useState(0);
  const { observation: o, checks, verdict } = patches[patch];
  const passed = checks.filter((c) => c.passed).length;
  const good = verdict === "verified";
  return (
    <section
      id="how-it-works"
      tabIndex={-1}
      aria-labelledby="how-title"
      className="lp-width lp-section lp-compare"
    >
      <div className="lp-explanation">
        <div className="lp-label">How it works</div>
        <h2 id="how-title">
          Two patches. <br />
          One extra shipment.
        </h2>
        <p>
          A customer retries an order after a lost confirmation. Both patches
          stop the Sentry error. Compare the recorded results to see which one
          ships twice.
        </p>
        <ul>
          <li>
            <GitBranch />
            Find the original retry rule in Entire.
          </li>
          <li>
            <FileCheck2 />
            Approve checks for status, receipt and shipment count.
          </li>
          <li>
            <PackageCheck />
            Replay the patches and inspect each result.
          </li>
        </ul>
        <a href="#guided" className="lp-link">
          Run guided review <ArrowRight />
        </a>
      </div>
      <div className="lp-record">
        <div className="lp-record-top">
          <span>Order retry</span>
          <code>Sample · {o.orderId}</code>
        </div>
        <div className="lp-toggles" role="group" aria-label="Select a patch">
          {["Quiet patch", "Correct fix"].map((text, i) => (
            <button
              aria-pressed={i === patch}
              key={i}
              onClick={() => select(i)}
            >
              {text}
            </button>
          ))}
        </div>
        <div aria-live="polite" aria-atomic="true">
          <div className="lp-retry">
            <span>
              <Check /> HTTP {o.retry.status}
            </span>
            <span>
              <Check />
              {o.trace.errors.length} Sentry errors
            </span>
          </div>
          <dl>
            <div>
              <dt>Original receipt</dt>
              <dd>{o.first.receipt}</dd>
            </div>
            <div>
              <dt>Receipt on retry</dt>
              <dd className={checks[1].passed ? "" : "lp-red"}>
                {o.retry.receipt}
              </dd>
            </div>
            <div>
              <dt>Warehouse records</dt>
              <dd className={checks[2].passed ? "" : "lp-red"}>
                {o.shipments.length}{" "}
                {o.shipments.length === 1 ? "shipment" : "shipments"}
              </dd>
            </div>
          </dl>
          <div className={good ? "lp-outcome is-good" : "lp-outcome"}>
            {good ? <CircleCheck /> : <CircleX />}
            <strong>{good ? "Verified" : "Failed"}</strong>
            <span>
              {passed} of {checks.length} checks passed
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}

function Research() {
  return (
    <section
      className="lp-study"
      tabIndex={-1}
      id="research"
      aria-labelledby="study-title"
    >
      <div className="lp-width lp-section">
        <div>
          <div className="lp-label">Decision memory study</div>
          <h2 id="study-title">What changes when the model knows the rule?</h2>
          <p>
            We gave Mistral 5 Flash the same 11 synthetic repair tasks twice.
            One prompt in each pair included the original business rule.
          </p>
          <a href="#study" className="lp-link">
            Explore all 22 attempts <ArrowRight />
          </a>
        </div>
        <div className="lp-chart">
          <h3>Tasks passing every check</h3>
          {(
            [
              ["Without the rule", 2],
              ["With the rule", 11],
            ] as const
          ).map(([label, count]) => (
            <div key={label}>
              <div className="lp-chart-label">
                {label} <b>{count} / 11</b>
              </div>
              <div aria-hidden="true" className="lp-blocks">
                {Array.from({ length: 11 }, (_, i) => (
                  <i key={i} className={i < count ? "filled" : ""} />
                ))}
              </div>
            </div>
          ))}
          <small>
            One attempt per condition. These results apply only to the 11 tasks
            we selected.
          </small>
        </div>
      </div>
    </section>
  );
}

export function Landing() {
  useEffect(() => {
    document.title = "Decision Firewall · Verify incident fixes";
  }, []);
  return (
    <div className="df-home">
      <Nav />
      <main>
        <Hero />
        <Comparison />
        <Research />
      </main>
      <footer className="lp-width lp-footer">
        <Wordmark />
        <nav aria-label="More resources">
          <a href="#reviews">Reviews</a>
          <a href="#teams">Teams</a>
          <a href="#guide">Integration guide</a>
          <a href={repo} target="_blank" rel="noreferrer">
            GitHub <ArrowUpRight />
          </a>
        </nav>
      </footer>
    </div>
  );
}
