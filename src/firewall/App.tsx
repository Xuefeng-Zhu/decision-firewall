import { useState, useEffect, useRef, type ReactNode } from "react";
import {
  ChevronDown,
  ArrowRight,
  ArrowUpRight,
  GitBranch,
  GitPullRequest,
  FolderGit2,
  BookOpenCheck,
  RefreshCw,
  LoaderCircle,
  ShieldCheck,
  GitCommitHorizontal,
  History,
  Unplug,
} from "lucide-react";
import {
  sampleRepo,
  sampleBranch,
  sourceUrl,
  type PublicState,
  type Project,
} from "../../shared/pr";
import type { Candidate } from "../../shared/discover-rules";
import { request } from "../ui";
import { Rules } from "./Rules";
import { Pulls } from "./Pulls";
import "./app.css";
import "./product.css";
import { Example, Start, Setup } from "./Example";
const hosted = import.meta.env.MODE === "pages";

export type Operations = {
  p: Project;
  busy: boolean;
  act: (action: string, data?: Record<string, unknown>) => Promise<void>;
};
export const short = (id: string) => id.slice(0, 8);
export const date = (value: string) =>
  new Date(value).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
export const jump = (to: string) => {
  location.hash = to;
};
export function External({
  url,
  children,
}: {
  url: string;
  children: ReactNode;
}) {
  return (
    <a className="fw-out" href={url} target="_blank" rel="noreferrer">
      {children}
      <ArrowUpRight aria-hidden size={14} />
    </a>
  );
}
export function Source({ repo, item }: { repo: string; item: Candidate }) {
  return (
    <>
      <p className="fw-quote">{item.quote}</p>
      <hr />
      <small>
        {item.checkpoint
          ? "Entire checkpoint"
          : item.path === "COMMIT_EDITMSG"
            ? "Commit message"
            : "Decision record"}
      </small>
      {item.checkpoint && <code className="fw-ref">{item.checkpoint}</code>}
      <External url={sourceUrl(repo, item)}>
        {item.path === "COMMIT_EDITMSG"
          ? "Commit"
          : item.path.split("/").at(-1) + " · line " + item.line}{" "}
        · {short(item.sha)}
      </External>
    </>
  );
}
function Connect({
  p,
  busy,
  act,
  authenticated,
}: {
  p: Project | null;
  busy: boolean;
  act: Operations["act"];
  authenticated: boolean;
}) {
  const [repo, setRepo] = useState(p?.repo ?? "");
  const [branch, setBranch] = useState(p?.branch ?? "");
  return (
    <section className="fw-connect">
      <div className="fw-intro">
        <h1>{p ? "Change repository" : "Connect a GitHub repository"}</h1>
        <p>
          Find decisions in recent commits and documents, then choose what each
          pull request must preserve.
        </p>
      </div>
      <div className="fw-grid">
        <form
          className="fw-card fw-pad fw-form"
          onSubmit={(e) => {
            e.preventDefault();
            void act("connect", { repo: repo.trim(), branch: branch.trim() });
          }}
        >
          <label>
            Public repository
            <input
              name="repo"
              placeholder="owner/repository or https://github.com/…"
              required
              value={repo}
              onChange={(e) => setRepo(e.target.value)}
            />
          </label>
          <label>
            Base branch <span>(optional)</span>
            <input
              name="branch"
              placeholder="Default branch"
              value={branch}
              onChange={(e) => setBranch(e.target.value)}
            />
          </label>
          <button className="primary" disabled={busy}>
            {busy ? (
              <>
                <LoaderCircle className="fw-spin" />
                Reading GitHub…
              </>
            ) : (
              <>
                Find business rules
                <ArrowRight />
              </>
            )}
          </button>
          <small className="fw-inline">
            <ShieldCheck />
            {authenticated
              ? "Read-only via GitHub CLI."
              : "Public GitHub API. No sign-in."}{" "}
            No repository changes.
          </small>
          {p ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void act("disconnect")}
            >
              <Unplug />
              Disconnect and keep local history
            </button>
          ) : (
            <div className="fw-example">
              <button
                className="plain"
                disabled={busy}
                type="button"
                onClick={() =>
                  void act("connect", {
                    repo: sampleRepo,
                    branch: sampleBranch,
                  })
                }
              >
                <FolderGit2 />
                Connect the order repository
                <ArrowRight />
              </button>
              <small>Read public PR #1 with synthetic data</small>
            </div>
          )}
        </form>
        <aside className="fw-card fw-pad fw-steps">
          <h2>How it works</h2>
          {[
            [
              History,
              "Find decisions",
              "Read up to 30 commit messages and four decision files on your base branch.",
            ],
            [
              BookOpenCheck,
              "Approve a rule",
              "Check the original wording and confirm what the test must prove.",
            ],
            [
              GitPullRequest,
              "Verify the fix",
              "Check JSON fields or replay a supported order handler. Unknown code stays unexecuted.",
            ],
          ].map(([Icon, title, body]) => (
            <div key={String(title)}>
              <b>
                <Icon />
              </b>
              <div>
                <h3>{String(title)}</h3>
                <p>{String(body)}</p>
              </div>
            </div>
          ))}
        </aside>
      </div>
    </section>
  );
}
function Shell({ route }: { route: string }) {
  const [, page] = route.split("/");
  const example = route.startsWith("#example");
  const landing = route === "" || route === "#home";
  const github = !example && !landing && !hosted;

  const [state, setState] = useState<PublicState>();
  const p = state?.project;
  const [error, note] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const tab = landing
    ? "start"
    : example
      ? page === "rules"
        ? "rules"
        : "pulls"
      : !p || page === "connect"
        ? "connect"
        : page === "rules"
          ? "rules"
          : "pulls";
  const prefix = example ? "#example" : "#github";
  const reviewsUrl = example ? prefix : prefix + "/pulls";
  const main = useRef<HTMLElement>(null);
  const startRoute = useRef(route);
  const [menu, toggle] = useState(false);
  const switcher = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!github) {
      note("");
      setState(undefined);
      return;
    }
    let live = true;
    request<PublicState>("firewall")
      .then((data) => {
        if (live) setState(data);
      })
      .catch(() => {
        if (live)
          note(
            "The local review service is unavailable. Start it with npm run firewall and reload.",
          );
      });
    return () => {
      live = false;
    };
  }, [github]);
  useEffect(() => {
    toggle(false);
    if (startRoute.current !== route)
      main.current?.focus({ preventScroll: true });
    startRoute.current = route;
  }, [route]);
  useEffect(() => {
    document.title =
      (landing
        ? "Review business rules before merging"
        : tab === "connect"
          ? "Connect GitHub"
          : tab === "rules"
            ? "Business rules"
            : example
              ? "Order retry review"
              : "Reviews") + " · Decision Firewall";
  }, [landing, example, tab]);
  async function act(action: string, data: Record<string, unknown> = {}) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    note("");
    toggle(false);
    try {
      const current = p
        ? {
            scope: p.repo + ":" + p.branch,
            version: p.decisions[0]?.version ?? 0,
            sha: p.sha,
          }
        : {};
      const value = await request<PublicState | { patch: string }>("firewall", {
        action,
        ...current,
        ...data,
      });
      if ("patch" in value) {
        const url = URL.createObjectURL(
          new Blob([value.patch], { type: "text/plain" }),
        );
        const a = document.createElement("a");
        a.download = "decision-firewall.patch";
        a.href = url;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        return;
      }
      if (!location.hash.startsWith("#github")) return;
      setState(value);
      if (action === "approve") jump("github/pulls");
      if (action === "connect" && tab === "connect")
        jump(
          value.project?.decisions.length && !value.project.needsReview
            ? "github/pulls"
            : "github/rules",
        );
      if (action === "disconnect") jump("github/connect");
    } catch (e) {
      note(
        e instanceof Error ? e.message : "Could not update. Please try again.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    if (
      !github ||
      !p?.decisions.length ||
      tab !== "pulls" ||
      busy ||
      p.error ||
      error
    )
      return;
    const timer = setTimeout(
      () => {
        if (!document.hidden) void act("sync");
      },
      state?.authenticated ? 60000 : 600000,
    );
    function resume() {
      if (
        !document.hidden &&
        p?.lastSync &&
        Date.now() - Date.parse(p.lastSync) >
          (state?.authenticated ? 60000 : 600000)
      )
        void act("sync");
    }
    document.addEventListener("visibilitychange", resume);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [state, busy, tab, error, github]);
  return (
    <div className={"fw" + (landing ? " fw-front" : "")}>
      <button className="fw-skip" onClick={() => main.current?.focus()}>
        Skip to content
      </button>
      <header>
        <nav className="fw-wrap" aria-label="Project">
          <a href="#home" className="fw-logo">
            <img src={import.meta.env.BASE_URL + "mark.svg"} alt="" />
            Decision Firewall
          </a>
          {github && p && (
            <>
              <div
                className="fw-repo"
                onBlur={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget)) toggle(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    toggle(false);
                    switcher.current?.focus();
                  }
                }}
              >
                <button
                  ref={switcher}
                  aria-expanded={menu}
                  className="plain"
                  onClick={() => toggle(!menu)}
                >
                  <span>{p.repo}</span>
                  <ChevronDown />
                </button>
                {menu && (
                  <div className="fw-drop">
                    <span>
                      <GitBranch />
                      {p.branch}
                    </span>
                    <External url={"https://github.com/" + p.repo}>
                      Open on GitHub
                    </External>
                    <a href="#github/connect" onClick={() => toggle(false)}>
                      Change repository
                    </a>
                    <button
                      className="plain"
                      onClick={() =>
                        void act("connect", { repo: p.repo, branch: p.branch })
                      }
                    >
                      Rescan decisions
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
          {example && <span className="fw-sample">Order example</span>}
          {example || (github && p) ? (
            <div className="fw-tabs">
              <a
                href={reviewsUrl}
                aria-current={tab === "pulls" ? "page" : undefined}
              >
                Reviews
              </a>
              <a
                href={prefix + "/rules"}
                aria-current={tab === "rules" ? "page" : undefined}
              >
                Rules
              </a>
            </div>
          ) : (
            <div className="fw-tools">
              {landing && !hosted ? (
                <a href="#github/pulls">
                  Open reviews <ArrowRight />
                </a>
              ) : (
                <a
                  href={
                    landing ? "https://github.com/" + sampleRepo : "#example"
                  }
                >
                  {landing ? "GitHub" : "Order example"} <ArrowRight />
                </a>
              )}
            </div>
          )}
        </nav>
      </header>
      <main className="fw-wrap" ref={main} tabIndex={-1}>
        {landing ? (
          <Start hosted={hosted} />
        ) : example ? (
          <Example rule={tab === "rules"} />
        ) : hosted ? (
          <Setup />
        ) : (
          <>
            <div role="status" aria-live="polite" className="fw-status">
              {busy && (
                <>
                  <RefreshCw className="fw-spin" />
                  Updating workspace…
                </>
              )}
            </div>
            {(error || p?.error) && (
              <div className="fw-alert" role="alert">
                <span>
                  {error || p?.error}{" "}
                  {p?.error && "Results may be out of date."}
                </span>
                <button
                  onClick={() => {
                    note("");
                    if (!state) location.reload();
                    else if (p?.error) void act("sync");
                  }}
                >
                  {p?.error ? "Retry" : !state ? "Reload" : "Dismiss"}
                </button>
              </div>
            )}
            {!state ? (
              !error && <p role="status">Opening workspace…</p>
            ) : !p || tab === "connect" ? (
              <Connect
                p={p ?? null}
                key={p?.repo}
                busy={busy}
                act={act}
                authenticated={state.authenticated}
              />
            ) : tab === "rules" ? (
              <Rules key={p.repo + p.sha} p={p} busy={busy} act={act} />
            ) : (
              <Pulls
                key={p.repo + p.branch}
                p={p}
                busy={busy}
                act={act}
                auth={state.authenticated}
              />
            )}
          </>
        )}
      </main>
      <footer className="fw-wrap">
        <span>
          <GitCommitHorizontal />
          {example
            ? "Recorded example · Synthetic order"
            : hosted
              ? "Browser preview"
              : "Local workspace"}
        </span>
        <div className="fw-more">
          {example ? (
            <a href="#github/pulls">
              {hosted ? "Set up locally" : "Open reviews"}
            </a>
          ) : (
            !landing && <a href="#example">Order example</a>
          )}
          <details
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.currentTarget.open = false;
                e.currentTarget.querySelector("summary")?.focus();
              }
            }}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget))
                e.currentTarget.open = false;
            }}
          >
            <summary>Evidence &amp; tools</summary>
            <div
              className="fw-drop"
              onClick={(e) => {
                if ((e.target as HTMLElement).closest("a"))
                  e.currentTarget.closest("details")!.open = false;
              }}
            >
              <a href="#guided">Replay the incident</a>
              <a href="#reviews">Saved reviews &amp; imports</a>
              <a href="#teams">Team settings</a>
              <a href="#study">Memory study</a>
              <a href="#archive">Earlier homepage</a>
              <External url={"https://github.com/" + sampleRepo}>
                GitHub repository
              </External>
            </div>
          </details>
        </div>
      </footer>
    </div>
  );
}
export default function App({ route }: { route: string }) {
  return <Shell route={route} />;
}
