import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  Users,
  Layers,
  FolderOpen,
  BookOpen,
  Clock3,
  ArrowUpRight,
  ScrollText,
  GitCompareArrows,
  FileUp,
  ClipboardPaste,
  Boxes,
  PackageCheck,
  Coins,
  Webhook,
  ChevronRight,
  Database,
  Plus,
  PlayCircle,
  Menu,
  X,
  Braces,
  BookMarked,
  ArrowRight,
  SquareTerminal,
  CodeXml,
  Atom,
  Search,
} from "lucide-react";
import { approve, evaluate, type CaseFile } from "../shared/cases";
import { listCases, saveCase, removeCase } from "./case-store";
import { type Seed, intake, presets, downloadFile, pretty } from "./work-data";
import { ContractForm, EvidenceForm, ErrorNote, explain } from "./ReviewEditor";
import { Report, Library, Score } from "./Report";
import { Modal, stamp } from "./ui";

import "./v2.css";
import "./resources.css";

const IncidentReview = lazy(() => import("./IncidentReview"));
const Study = lazy(() => import("./Study").then((m) => ({ default: m.Study })));
const Teams = lazy(() => import("./Teams").then((m) => ({ default: m.Teams })));
const repo = "https://github.com/Xuefeng-Zhu/decision-firewall";
const titles: Record<string, string> = {
  incident: "Guided review",
  guided: "Guided review",
  study: "Memory study",
  teams: "Teams",
  join: "Invitation",
  reviews: "Reviews",
  contracts: "Contracts",
  runs: "Run history",
  guide: "Integration guide",
  new: "New review",
  edit: "New version",
  check: "Evidence",
  review: "Review details",
};
const nav = [
  ["reviews", "Reviews", FolderOpen],
  ["contracts", "Contracts", ScrollText],
  ["runs", "Run history", Clock3],
  ["teams", "Teams", Users],
] as const;
function Sidebar({ page, count }: { page: string; count: number }) {
  const [open, toggle] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <div
      className="df-side"
      onClick={(e) => {
        if ((e.target as Element).closest("a")) toggle(false);
      }}
      onKeyDown={(e) => {
        if (open && e.key === "Escape") {
          toggle(false);
          trigger.current?.focus();
        }
      }}
    >
      <div className="df-brand">
        <a href="#home" aria-label="Decision Firewall home">
          <img alt="" src={import.meta.env.BASE_URL + "mark.svg"} />
          Decision Firewall
        </a>
        <button
          className="icon"
          aria-label="Navigation"
          ref={trigger}
          aria-expanded={open}
          aria-controls="df-links"
          onClick={() => toggle(!open)}
        >
          {open ? <X /> : <Menu />}
        </button>
      </div>
      <nav
        id="df-links"
        aria-label="Workspace"
        className={open ? "df-expanded" : ""}
      >
        <div className="df-group">Workspace</div>
        {nav.map(([route, name, Icon]) => (
          <a
            key={route}
            aria-current={route === page ? "page" : undefined}
            href={"#" + route}
          >
            <Icon />
            {name}
            {route === "reviews" && count > 0 && (
              <span aria-hidden="true">{count}</span>
            )}
          </a>
        ))}
        <div className="df-group">Resources</div>
        <a href="#guide" aria-current={page === "guide" ? "page" : undefined}>
          <BookOpen />
          Integration guide
        </a>
        <a
          href="#guided"
          aria-current={
            page === "guided" || page === "incident" ? "page" : undefined
          }
        >
          <GitCompareArrows />
          Guided review
        </a>
        <a href="#study" aria-current={page === "study" ? "page" : undefined}>
          <Atom />
          Memory study
        </a>
        <div className="df-links">
          <a
            href={import.meta.env.DEMO_YOUTUBE}
            target="_blank"
            rel="noreferrer"
          >
            <PlayCircle />
            Watch video
            <ArrowUpRight />
          </a>
          <a href={repo} target="_blank" rel="noreferrer">
            <CodeXml />
            GitHub
            <ArrowUpRight />
          </a>
        </div>
      </nav>
    </div>
  );
}

function RoutingArt() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 330 184"
      className="df-art"
      fill="none"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <defs>
        <pattern id="dots" width="14" height="14" patternUnits="userSpaceOnUse">
          <circle cx="7" cy="7" r="1.15" fill="#d4d2ef" />
        </pattern>
        <linearGradient id="ink" x2="0.85" y2="1">
          <stop stopColor="#8679fa" />
          <stop offset="1" stopColor="#4636c4" />
        </linearGradient>
      </defs>
      <rect width="330" height="184" fill="url(#dots)" />
      <g stroke="#a29adf" strokeWidth="1.6">
        <path d="M49 92h217M45 48h44q12 0 12 12v20q0 12 12 12m-68 44h44q12 0 12-12v-20q0-12 12-12M218 92q14 0 14-14V62q0-14 14-14h33M218 92q14 0 14 14v16q0 14 14 14h33" />
        <path
          d="m121 88 4 4-4 4m129-52 4 4-4 4m-4 80 4 4-4 4"
          stroke="#695bd3"
        />
      </g>
      {[48, 92, 136].map((y, i) => (
        <g key={y} transform={"translate(30 " + (y - 15) + ")"}>
          <rect
            width="46"
            height="30"
            rx="6"
            fill="white"
            stroke="#b6b3d6"
            strokeWidth="1.3"
          />
          <path
            d="M10 11h12m-12 8h23m-6-8h8"
            stroke={i === 1 ? "#695bd3" : "#aba9cc"}
            strokeWidth="2.6"
          />
        </g>
      ))}
      <rect
        x="132"
        y="53"
        width="78"
        height="84"
        rx="20"
        fill="#4b36c8"
        opacity=".17"
      />
      <rect
        x="132"
        y="51"
        width="78"
        height="78"
        rx="20"
        fill="url(#ink)"
        stroke="#5544d5"
      />
      <path d="M171 67l21 8v13q0 16-21 27-21-11-21-27V75z" fill="white" />
      <path
        d="m159 81 12-5 12 5v6l-12-5-12 5zm0 10 12-5 12 5-3 5-9-4-9 4zm6 8 6-3 6 3-6 4z"
        fill="#6655de"
      />
      <g strokeWidth="1.4">
        <circle cx="281" cy="48" r="17" fill="#e3f8f2" stroke="#4cb198" />
        <circle cx="281" cy="136" r="17" fill="#fff0f1" stroke="#e88a9b" />
      </g>
      <path d="m274 48 5 5 9-10" stroke="#078462" strokeWidth="3" />
      <path d="m276 131 10 10m0-10-10 10" stroke="#d75163" strokeWidth="3" />
    </svg>
  );
}

function Home({
  files,
  start,
  restore,
}: {
  files: CaseFile[];
  start: (seed?: Seed) => void;
  restore: (file: CaseFile) => Promise<void>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [error, fail] = useState(""),
    [busy, lock] = useState(false),
    [drag, hover] = useState(false),
    [paste, show] = useState(false),
    [query, search] = useState(""),
    [status, filter] = useState("");
  const [text, setText] = useState("");
  async function load(file: File) {
    if (busy) return;
    lock(true);
    fail("");
    try {
      const imported = await intake(file);
      if ("format" in imported) await restore(imported);
      else start(imported);
    } catch (e) {
      fail(explain(e));
    } finally {
      lock(false);
    }
  }
  const visible = files.filter((f) => {
    const { policy, hash } = f.revisions.at(-1)!;
    const run = f.runs.findLast((r) => r.revision === hash);
    return (
      (status === "" ||
        (status === "pending"
          ? !run
          : run?.candidates.some((c) => c.assessment.verdict === status))) &&
      [policy.name, policy.service, policy.reviewer, policy.source]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase())
    );
  });
  const importActions = (
    <div className="df-inline">
      <button disabled={busy} onClick={() => input.current?.click()}>
        <FileUp />
        {files.length ? "Import file" : "Browse files"}
      </button>
      <button
        className="df-text"
        disabled={busy}
        onClick={() => {
          fail("");
          show(true);
        }}
      >
        <ClipboardPaste />
        Paste JSON
      </button>
    </div>
  );
  return (
    <>
      <div className="df-title">
        <div>
          <h1>Reviews</h1>
          <p>Compare patches against the business rules you approve.</p>
        </div>
        <button className="primary" onClick={() => start()}>
          <Plus />
          New review
        </button>
      </div>
      <input
        type="file"
        hidden
        ref={input}
        accept=".json,application/json"
        aria-label="Import JSON"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void load(file);
          e.target.value = "";
        }}
      />
      {paste && (
        <Modal
          icon={Braces}
          title="Paste JSON"
          close={() => {
            fail("");
            show(false);
          }}
        >
          <div className="df-dialog df-stack">
            <label>
              Sanitized evidence, contract or saved review
              <textarea
                className="df-json"
                rows={12}
                spellCheck={false}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={'{ "retry": { "status": 200 } }'}
              />
            </label>
            <ErrorNote>{error}</ErrorNote>
            <div className="df-actions">
              <button
                onClick={() => {
                  fail("");
                  show(false);
                }}
              >
                Cancel
              </button>
              <button
                className="primary"
                disabled={!text.trim() || busy}
                onClick={() => load(new File([text], "evidence.json"))}
              >
                Import
              </button>
            </div>
          </div>
        </Modal>
      )}
      {!paste && <ErrorNote>{error}</ErrorNote>}
      <div
        className={
          (files.length ? "df-import-small" : "df-import") +
          (drag ? " df-drag" : "")
        }
        onDragOver={(e) => {
          e.preventDefault();
          hover(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null))
            hover(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          hover(false);
          if (e.dataTransfer.files.length === 1)
            void load(e.dataTransfer.files[0]);
          else fail("Drop one JSON file at a time.");
        }}
      >
        {files.length ? (
          <>
            <span>Drop a JSON file here</span>
            {importActions}
          </>
        ) : (
          <>
            <div>
              <h2>Bring your own evidence</h2>
              <p>
                Drop a JSON file here to start with test results, import a
                contract or reopen an exported review.
              </p>
              {importActions}
            </div>
            <RoutingArt />
          </>
        )}
      </div>
      <div className="df-storage">
        <Database />
        Use sanitized data only. Reviews stay in this browser.{" "}
        <a href="#guide">Storage details</a>
      </div>
      {files.length > 0 && (
        <>
          <div className="df-split df-filters">
            <label>
              <Search />
              <input
                type="search"
                value={query}
                placeholder="Search reviews or services"
                aria-label="Search reviews"
                onChange={(e) => search(e.target.value)}
              />
            </label>
            <select
              aria-label="Filter by latest outcome"
              value={status}
              onChange={(e) => filter(e.target.value)}
            >
              <option value="">Any outcome</option>
              <option value="passed">Passed</option>
              <option value="failed">Failed</option>
              <option value="incomplete">Incomplete</option>
              <option value="pending">Awaiting evidence</option>
            </select>
          </div>
          <section className="df-list" aria-label="Your reviews">
            {!visible.length && (
              <p className="df-detail-inset">No reviews match your filters.</p>
            )}
            {visible.map((f) => {
              const version = f.revisions.at(-1)!,
                policy = version.policy,
                run = f.runs.findLast((r) => r.revision === version.hash);
              return (
                <a className="df-row" key={f.id} href={"#review/" + f.id}>
                  <span className="df-tile">
                    <BookMarked />
                  </span>
                  <span className="df-grow">
                    <strong>{policy.name}</strong>
                    <small>
                      {policy.service} · v{version.version} ·{" "}
                      {stamp(run?.createdAt ?? version.approvedAt)}
                    </small>
                  </span>
                  <Score run={run} />
                  <ChevronRight />
                </a>
              );
            })}
          </section>
        </>
      )}
      <div className="df-split df-templates">
        <h2>Start from a template</h2>
        <span>Editable rules · Synthetic inputs</span>
      </div>
      <div className="df-list">
        {presets.map((seed, i) => {
          const Icon = [PackageCheck, Coins, Webhook][i];
          return (
            <button
              className="df-row"
              key={seed.policy.name}

              onClick={() => start(seed)}
            >
              <span className={"df-tile df-tone" + i}>
                <Icon />
              </span>
              <span className="df-grow">
                <strong>{seed.policy.name}</strong>
                <small>
                  {
                    [
                      "Keep the original receipt when a shipment retries.",
                      "Prevent a second hold after a payment retry.",
                      "Acknowledge a webhook without repeating its side effects.",
                    ][i]
                  }
                </small>
              </span>
              <span className="df-qty">{seed.policy.rules.length} checks</span>
              <ChevronRight />
            </button>
          );
        })}
      </div>
      <div className="df-foot">
        <a href="#guided">
          <GitCompareArrows />
          Walk through an incident <ArrowRight />
        </a>
        <a href="#guide">
          <SquareTerminal />
          Run checks in CI
        </a>
      </div>
    </>
  );
}

function Guide() {
  const { policy, candidates } = presets[1];
  return (
    <>
      <div className="df-title">
        <div>
          <h1>Integration guide</h1>
          <p>
            Use the same contract in a browser review and your test pipeline.
          </p>
        </div>
      </div>
      <div className="df-form">
        <section className="df-panel df-stack">
          <h2>
            <Boxes />
            Local storage and privacy
          </h2>
          <p>
            Use sanitized, non-sensitive data. The workspace reads files locally
            and saves approved contracts and completed runs in unencrypted
            IndexedDB. Other apps on this origin can access that storage. Drafts
            and unsaved inputs disappear on reload.
          </p>
          <p>
            Local reviews stay private until you choose to share one in Teams.
            Clearing browser data or leaving a private session can delete your
            reviews. Export a review for backup. Importing it checks every
            result and hash and refuses to overwrite a saved copy. A reviewer
            name and hashes are not proof of identity.
          </p>
          <p>
            The <a href="#guided">guided order review</a> uses a synthetic
            order. After a replay, choose <strong>Open in Reviews</strong> to
            bring the observations into a new contract.
          </p>
        </section>
        <section className="df-panel df-stack">
          <h2>
            <Braces />
            Collect a JSON observation
          </h2>
          <p>
            Run each build from the same starting state in your own test
            harness. Collect a JSON object with observable outcomes. Keep the
            expected values in a separate approved contract.
          </p>
          <pre>{pretty(candidates[1].evidence)}</pre>
          <div className="df-inline">
            <button
              onClick={() =>
                downloadFile(candidates[1].evidence, "candidate.json", true)
              }
            >
              Download evidence
            </button>
            <button
              onClick={() =>
                downloadFile(
                  { ...policy, reviewer: "Example reviewer" },
                  "example-policy.json",
                  true,
                )
              }
            >
              Download sample contract
            </button>
          </div>
          <p>
            Each input can be up to 512 KiB. Each review file can hold up to 5
            MiB. Use a new review for a separate incident.
          </p>
        </section>
        <section className="df-panel df-stack">
          <h2>
            <SquareTerminal />
            Run checks in CI
          </h2>
          <p>
            Clone the{" "}
            <a href={repo} target="_blank" rel="noreferrer">
              repository
            </a>
            , use Node.js 24.4 or newer and install dependencies with npm ci.
            Select Export contract in your review, save it as
            approved-policy.json, and run this command from the repository root.
          </p>
          <pre>
            node --import tsx scripts/check-review.ts approved-policy.json
            candidate.json
          </pre>
          <p>
            Exit 0 means every check passed. Exit 1 indicates a failed check.
            Exit 2 means invalid or incomplete input. Require exit 0 to proceed.
          </p>
          <p>
            For a round trip, choose Export review instead. Save it as
            review.json and use the following command. Then open the original
            review and select Import run to verify and append the new result.
          </p>
          <pre>
            node --import tsx scripts/check-review.ts --review review.json
            candidate.json &gt; checked-review.json
          </pre>
          <p>
            The review export includes earlier inputs and results. Only run this
            in a trusted environment. Keep the exit code even if your pipeline
            archives failed checks.
          </p>
          <a
            href={repo + "/blob/main/docs/check-review.md"}
            target="_blank"
            rel="noreferrer"
          >
            Full reference and examples ↗
          </a>
        </section>
      </div>
    </>
  );
}

export function Workbench({ route }: { route: string }) {
  const [page, id, runId] = route.split("/");
  const incident = page === "incident" || page === "guided";
  const resource = incident || page === "study";
  const inTeams = page === "teams" || page === "join";
  const [files, setFiles] = useState<CaseFile[]>([]),
    [ready, setReady] = useState(false),
    [error, fail] = useState(""),
    [invalid, warn] = useState(0);
  const [seed, setSeed] = useState<Seed>(),
    [pending, hold] = useState<{ id: string; seed: Seed }>();
  const file = files.find((f) => f.id === id);
  useEffect(() => {
    let ignore = false;
    listCases()
      .then((data) => {
        if (!ignore) {
          setFiles(data.files);
          warn(data.invalid);
          setReady(true);
        }
      })
      .catch((e) => fail(explain(e)));
    return () => {
      ignore = true;
    };
  }, []);
  const title = Object.hasOwn(titles, page) ? titles[page] : "Unavailable";
  useEffect(() => {
    document.title = title + " · Decision Firewall";
    if (page !== "new") setSeed(undefined);
    if (page !== "check") hold(undefined);
  }, [page, title]);
  const start = (value?: Seed) => {
    setSeed(value);
    location.hash = "new";
  };
  async function store(next: CaseFile, previous?: CaseFile) {
    await saveCase(next, previous);
    setFiles((rows) => [next, ...rows.filter((row) => row.id !== next.id)]);
  }
  function content() {
    if (page === "guide") return <Guide />;
    if (resource)
      return (
        <Suspense fallback={<p role="status">Opening {title}…</p>}>
          {incident ? (
            <IncidentReview guided={page === "guided"} start={start} />
          ) : (
            <Study
              exit={() => {
                location.hash = "incident";
              }}
            />
          )}
        </Suspense>
      );
    if (inTeams)
      return (
        <Suspense fallback={<p role="status">Loading team tools…</p>}>
          <Teams route={route} files={files} start={start} />
        </Suspense>
      );
    if (!ready)
      return error ? (
        <ErrorNote>{error}</ErrorNote>
      ) : (
        <p role="status">Opening reviews…</p>
      );
    if (page === "reviews")
      return (
        <Home
          start={start}
          files={files}
          restore={async (imported) => {
            await store(imported);
            location.hash = "review/" + imported.id;
          }}
        />
      );
    if (page === "contracts" || page === "runs")
      return <Library files={files} runs={page === "runs"} start={start} />;
    if (page === "new" || (page === "edit" && file)) {
      const prior = page === "edit" ? file : undefined;
      const draft = prior ? undefined : seed;
      return (
        <ContractForm
          file={prior}
          seed={draft}
          save={async (policy) => {
            const next = await approve(policy, prior);
            await store(next, prior);
            if (draft) hold({ id: next.id, seed: draft });
            location.hash = "check/" + next.id;
          }}
        />
      );
    }
    if (page === "check" && file) {
      const previousRun = runId
        ? file.runs.find((r) => r.id === runId)
        : undefined;
      return (
        <EvidenceForm
          file={file}
          candidates={
            previousRun?.candidates ??
            (pending?.id === id ? pending.seed.candidates : undefined)
          }
          save={async (rows) => {
            const next = await evaluate(file, rows);
            await store(next, file);
            location.hash = "review/" + file.id + "/" + next.runs.at(-1)!.id;
          }}
        />
      );
    }
    if (page === "review" && file)
      return (
        <Report
          file={file}
          runId={runId}
          append={async (next) => {
            await store(next, file);
            location.hash = "review/" + file.id + "/" + next.runs.at(-1)!.id;
          }}
          remove={async () => {
            await removeCase(file);
            setFiles((rows) => rows.filter((r) => r.id !== file.id));
            location.hash = "reviews";
          }}
        />
      );
    return (
      <div className="df-stack">
        <h1>Review unavailable</h1>
        <p>
          Reviews are saved on the browser that created them. Import an exported
          review file to open it here.
        </p>
        <a href="#reviews">Back to reviews</a>
      </div>
    );
  }
  return (
    <div className="df-desk">
      <Sidebar page={page} count={files.length} />
      <div className="df-work">
        <div className="df-bar">
          <div>
            <Layers />
            <span>Workspace</span>
            <ChevronRight />
            {["new", "edit", "review", "check"].includes(page) && (
              <>
                <a className="df-back" href="#reviews">
                  Reviews
                </a>
                <ChevronRight className="df-back" />
              </>
            )}
            <b>{title}</b>
          </div>
          {resource ? (
            <a
              className="df-resource-home"
              aria-label="Back to reviews"
              href="#reviews"
            >
              <FolderOpen />
              Reviews
            </a>
          ) : (
            !inTeams && (
              <a href="#guide">
                <Database />
                Stored locally
              </a>
            )
          )}
          {!resource && (
            <a className="df-mobile-guide" href="#guided">
              Guided review
              <ArrowRight />
            </a>
          )}
        </div>
        <main
          className={
            resource
              ? "df-main df-resource " +
                (incident ? "df-incident" : "df-research")
              : "df-main"
          }
          key={incident ? "incident" : route}
        >
          {invalid > 0 && (
            <ErrorNote>
              {invalid} saved reviews could not be verified and were left
              untouched.
            </ErrorNote>
          )}
          {content()}
        </main>
      </div>
    </div>
  );
}
