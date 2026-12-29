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
          Check proposed changes against the business rules your team agreed on.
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
              ? "Read-only access through your GitHub CLI."
              : "Public GitHub API. No sign-in required."}{" "}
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
                Try the order repository
                <ArrowRight />
              </button>
              <small>Real GitHub history · Synthetic order data</small>
            </div>
          )}
        </form>
        <aside className="fw-card fw-pad fw-steps">
          <h2>How it works</h2>
          {[
            [
              History,
              "Find decisions",
              "Read recent commits and decision files on your base branch.",
            ],
            [
              BookOpenCheck,
              "Approve a rule",
              "Check the original wording and confirm what the test must prove.",
            ],
            [
              GitPullRequest,
              "Verify the fix",
              "See what changed in the pull request and which checks passed.",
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
function Shell({ page }: { page: string }) {
  const [state, setState] = useState<PublicState>();
  const p = state?.project;
  const [error, note] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const tab =
    !p || page === "connect"
      ? "connect"
      : page === "rules" || (!page && (!p.decisions.length || p.needsReview))
        ? "rules"
        : "pulls";
  const [menu, toggle] = useState(false);
  const switcher = useRef<HTMLButtonElement>(null);
  useEffect(() => {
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
  }, []);
  useEffect(() => {
    toggle(false);
    document.title =
      (tab === "connect"
        ? "Connect GitHub"
        : tab === "rules"
          ? "Business rules"
          : "Pull requests") + " · Decision Firewall";
  }, [page, tab]);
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
      setState(value);
      if (action === "approve") jump("github/pulls");
      if (action === "connect" || action === "disconnect") jump("github");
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
    if (!p?.decisions.length || tab !== "pulls" || busy || p.error || error)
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
  }, [state, busy, tab, error]);
  return (
    <div className="fw">
      <header>
        <nav className="fw-wrap" aria-label="Project">
          <a href="#github" className="fw-logo">
            <img src={import.meta.env.BASE_URL + "mark.svg"} alt="" />
            Decision Firewall
          </a>
          {p && (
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
              <div className="fw-tabs">
                <a
                  href="#github/pulls"
                  aria-current={tab === "pulls" ? "page" : undefined}
                >
                  Pull requests
                </a>
                <a
                  href="#github/rules"
                  aria-current={tab === "rules" ? "page" : undefined}
                >
                  Rules
                </a>
              </div>
            </>
          )}
        </nav>
      </header>
      <main className="fw-wrap">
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
              {error || p?.error} {p?.error && "Results may be out of date."}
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
      </main>
      <footer className="fw-wrap">
        <span>
          <GitCommitHorizontal />
          Local workspace
        </span>
        <a href="#home">
          Previous demo <ArrowUpRight />
        </a>
      </footer>
    </div>
  );
}
export default function App({ route }: { route: string }) {
  return <Shell page={route.split("/")[1] ?? ""} />;
}
