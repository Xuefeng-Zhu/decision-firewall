import { Component, useEffect, useState, type ReactNode } from "react";
import {
  useMutation,
  useAction,
  useQuery,
  useConvexConnectionState,
} from "convex/react";
import { makeFunctionReference } from "convex/server";
import { ConvexError } from "convex/values";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Cloud,
  CloudOff,
  CloudUpload,
  Copy,
  Download,
  FileCheck2,
  GitBranch,
  Link2,
  LockKeyhole,
  LogOut,
  MessageSquare,
  Play,
  Plus,
  ShieldCheck,
  Trash2,
  Users,
  Activity,
} from "lucide-react";
import {
  teamApi,
  type TeamDetail,
  type InviteRole,
  type TeamReview,
  type TeamSummary,
} from "../teams/api";
import type { SentryEvidence } from "../server/sentry-read";
import { readCase, approve, evaluate, type CaseFile } from "../shared/cases";
import { useSession } from "./cloud-auth";
import {
  ContractForm,
  EvidenceForm,
  RuleList,
  ErrorNote,
} from "./ReviewEditor";
import { ResultGrid } from "./Report";
import { Modal, stamp, short } from "./ui";
import { downloadFile, pretty, reviewReplay, type Seed } from "./work-data";

const docs =
  "https://github.com/Xuefeng-Zhu/decision-firewall/blob/main/docs/cloud-auth.md";
const runCount = (n: number) => n + (n === 1 ? " run" : " runs");
const when = (time: number) => stamp(new Date(time).toISOString());
const url = (teamId: string, reviewId?: string) =>
  "#teams/" + teamId + (reviewId ? "/" + reviewId : "");
const go = (hash: string) => {
  location.hash = hash;
};
const friendly = (error: unknown) =>
  error instanceof ConvexError && typeof error.data === "string"
    ? error.data
    : "The team service could not complete this request. Check your access and connection.";
function useOperation() {
  const [error, fail] = useState(""),
    [busy, lock] = useState(false);
  const run = async (action: () => Promise<unknown>) => {
    if (busy) return;
    lock(true);
    fail("");
    try {
      await action();
    } catch (e) {
      fail(friendly(e));
    } finally {
      lock(false);
    }
  };
  return { run, error, busy };
}
class TeamBoundary extends Component<
  { children: ReactNode },
  { error: boolean }
> {
  state = { error: false };
  static getDerivedStateFromError() {
    return { error: true };
  }
  render() {
    return this.state.error ? (
      <section className="df-panel df-stack">
        <h1>Team view unavailable</h1>
        <p>
          The review may have moved or your access may have changed. Your local
          reviews are safe.
        </p>
        <a href="#teams">All teams</a>
        <button onClick={() => location.reload()}>Reconnect</button>
      </section>
    ) : (
      this.props.children
    );
  }
}
type Props = { route: string; files: CaseFile[]; start: (seed: Seed) => void };
function LocalTeams({ files }: { files: CaseFile[] }) {
  const [choice, choose] = useState("");
  const file = files.find((f) => f.id === choice) ?? files[0];
  const policy = file?.revisions.at(-1)?.policy;
  return (
    <>
      <div className="df-title">
        <div>
          <h1>Team workspace</h1>
          <p>
            Pass a review to a teammate or set up a shared workspace for live
            updates.
          </p>
        </div>
      </div>
      <div className="team-options">
        <section className="df-panel df-stack">
          <div className="team-symbol">
            <FileCheck2 />
          </div>
          <h2>Share a review file</h2>
          <p>
            Download a copy and send it privately. Your teammate can open it in
            Reviews to recheck every result on their device.
          </p>
          {file && policy ? (
            <>
              <label>
                Local review
                <select
                  value={file.id}
                  onChange={(e) => choose(e.target.value)}
                >
                  {files.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.revisions.at(-1)!.policy.name} · {short(f.id)}
                    </option>
                  ))}
                </select>
              </label>
              <small>
                {policy.service} · v{file.revisions.length} ·{" "}
                {runCount(file.runs.length)}. The file includes every input,
                earlier version and reviewer label.
              </small>
              <div className="df-inline">
                <button
                  className="primary"
                  onClick={() =>
                    downloadFile(
                      file,
                      "team-review-" + short(file.id) + ".json",
                    )
                  }
                >
                  <Download />
                  Export review
                </button>
                <a href={"#review/" + file.id}>Inspect first</a>
              </div>
            </>
          ) : (
            <>
              <small>
                No saved reviews on this device. Approve a contract or import an
                existing review to start.
              </small>
              <a href="#reviews">Create or import a review →</a>
            </>
          )}
        </section>
        <section className="df-panel df-stack team-replay">
          <div className="team-symbol">
            <Users />
          </div>
          <h2>Work together in real time</h2>
          <p>
            In a private test environment, sign in with WorkOS and choose which
            reviews to sync with Convex.
          </p>
          <ul>
            <li>Invite editors and viewers with expiring links</li>
            <li>Discuss evidence and compare new runs</li>
            <li>Review saved Sentry traces alongside results</li>
          </ul>
          <small>
            Cloud sign-in is disabled on this site. Your records stay in this
            browser.
          </small>
          <a href={docs} target="_blank" rel="noreferrer">
            Set up a private workspace ↗
          </a>
        </section>
      </div>
      <a href="#reviews" className="team-return">
        Continue locally <ArrowRight />
      </a>
    </>
  );
}
export function Teams({ route, files, start }: Props) {
  const session = useSession();
  const joining = route.startsWith("join/");
  if (!session.enabled && !joining)
    return (
      <>
        <ErrorNote>{session.error}</ErrorNote>
        <LocalTeams files={files} />
      </>
    );
  return (
    <>
      <div className="df-split team-toolbar">
        <a href={route === "teams" ? "#reviews" : "#teams"}>
          <ArrowLeft />
          {route === "teams" ? "Local reviews" : "All teams"}
        </a>
        {session.enabled && (
          <div className="df-inline">
            <span className="team-role">WorkOS · Staging</span>
            {session.user?.email}
            {session.canSignOut && (
              <button onClick={() => void session.signOut()}>
                <LogOut />
                Sign out
              </button>
            )}
          </div>
        )}
      </div>
      <ErrorNote>{session.error}</ErrorNote>
      {!session.user ? (
        <div className="team-gate df-panel">
          <div className="team-symbol">
            <Users />
          </div>
          <h1>{joining ? "Team invitation" : "Team workspace"}</h1>
          <p>
            {session.enabled
              ? "Sign in to share reviews, compare runs and discuss changes with your team. Only share sanitized test data."
              : "The public workspace keeps your data on this device. Team sign-in is available in a separately configured development environment."}
          </p>
          {session.enabled ? (
            <>
              <div className="df-inline">
                <button
                  className="primary"
                  disabled={session.loading}
                  onClick={() => void session.signIn()}
                >
                  <LockKeyhole />
                  {session.loading ? "Connecting…" : "Sign in with WorkOS"}
                </button>
                <button
                  disabled={session.loading}
                  onClick={() => void session.signUp()}
                >
                  Create account
                </button>
              </div>
              <small>
                Internal testing only. WorkOS manages identity. Convex stores
                only reviews you explicitly share, plus team membership and
                comments.
              </small>
            </>
          ) : (
            <div className="df-inline">
              <a href={docs} target="_blank" rel="noreferrer">
                Set up a private workspace ↗
              </a>
              <a href="#reviews">Continue locally</a>
            </div>
          )}
        </div>
      ) : (
        <TeamBoundary key={session.user.id + ":" + route}>
          <Connected route={route} files={files} start={start} />
        </TeamBoundary>
      )}
    </>
  );
}
function Connected({ route, files, start }: Props) {
  const [page, id, reviewId] = route.split("/");
  const state = useConvexConnectionState();
  const teams = useQuery(teamApi.list, {});
  const create = useMutation(teamApi.create),
    join = useMutation(teamApi.join);
  const [name, set] = useState("");
  const { error, busy, run } = useOperation();
  useEffect(() => {
    if (page === "join")
      history.replaceState(null, "", location.pathname + "#join");
  }, [page]);
  if (!teams && !state.isWebSocketConnected)
    return (
      <div className="df-panel df-stack" role="status">
        <CloudOff />
        <h2>Connecting to the team service…</h2>
        <p>Changes will be available when the connection returns.</p>
        <a href="#reviews">Use local reviews</a>
      </div>
    );
  if (page === "join")
    return (
      <div className="df-panel df-stack">
        <h1>Team invitation</h1>
        {id && /^[0-9a-f]{64}$/.test(id) ? (
          <>
            <p>
              Only join if you trust the sender. Your member name will be
              visible to this team. Your local reviews stay private.
            </p>
            <ErrorNote>{error}</ErrorNote>
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                run(async () => go(url(await join({ token: id }))))
              }
            >
              Join team
            </button>
          </>
        ) : (
          <p>Open the original invitation link to join.</p>
        )}
      </div>
    );
  if (!teams) return <p role="status">Loading teams…</p>;
  if (id) {
    const team = teams.find((t) => t.id === id);
    return team ? (
      <TeamSpace
        key={id}
        team={team}
        files={files}
        reviewId={reviewId}
        start={start}
      />
    ) : (
      <>
        <h1>Team unavailable</h1>
        <p>Check your membership and account.</p>
      </>
    );
  }
  return (
    <>
      <div className="df-title">
        <div>
          <h1>Teams</h1>
          <p>
            Shared reviews update in real time. Local reviews stay private until
            you share them.
          </p>
        </div>
      </div>
      {teams.length > 0 && (
        <div className="df-list">
          {teams.map((t) => (
            <a key={t.id} href={url(t.id)} className="df-row">
              <span className="df-tile">
                <Users />
              </span>
              <strong className="df-grow">{t.name}</strong>
              <span className="team-role">{t.role}</span>
              <ChevronRight />
            </a>
          ))}
        </div>
      )}
      <form
        className="df-panel df-stack team-create"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => go(url(await create({ name }))));
        }}
      >
        <h2>
          <Plus />
          Create a team
        </h2>
        <label>
          Team name
          <input
            value={name}
            maxLength={80}
            required
            placeholder="Release engineering"
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <ErrorNote>{error}</ErrorNote>
        <button className="primary" disabled={busy || !name.trim()}>
          Create team
        </button>
      </form>
    </>
  );
}

function TeamSpace({
  team,
  files,
  reviewId,
  start,
}: {
  team: TeamSummary;
  files: CaseFile[];
  reviewId?: string;
  start: Props["start"];
}) {
  const detail = useQuery(teamApi.detail, { teamId: team.id });
  const [tab, choose] = useState("reviews");
  const [share, show] = useState(false);
  if (!detail) return <p role="status">Loading team…</p>;
  if (reviewId && !detail.reviews.some((item) => item.id === reviewId))
    return (
      <section className="df-panel df-stack" role="status">
        <h1>Shared review unavailable</h1>
        <p>This review may have been deleted. Your local reviews are safe.</p>
        <a href={url(team.id)}>Return to team</a>
      </section>
    );
  if (reviewId) return <ReviewRoom team={detail} reviewId={reviewId} />;
  const editable = team.role !== "viewer";
  return (
    <>
      <div className="df-title">
        <div>
          <h1>{team.name}</h1>
          <p>
            {team.role} · {detail.members.length}{" "}
            {detail.members.length === 1 ? "member" : "members"} · Shared in
            Convex
          </p>
        </div>
        {editable && (
          <button className="primary" onClick={() => show(true)}>
            <CloudUpload />
            Share local review
          </button>
        )}
      </div>
      <div className="team-switch">
        <button
          aria-label="Team reviews"
          aria-pressed={tab === "reviews"}
          onClick={() => choose("reviews")}
        >
          <FileCheck2 />
          Reviews
        </button>
        <button
          aria-pressed={tab === "members"}
          onClick={() => choose("members")}
        >
          <Users />
          Members
        </button>
        {editable && (
          <button
            aria-pressed={tab === "sentry"}
            onClick={() => choose("sentry")}
          >
            <Activity />
            Sentry
          </button>
        )}
      </div>
      {tab === "members" ? (
        <Members team={detail} />
      ) : tab === "sentry" && editable ? (
        <SentryImport teamId={team.id} start={start} />
      ) : detail.reviews.length ? (
        <div className="df-list">
          {detail.reviews.map((review) => (
            <a
              className="df-row"
              key={review.id}
              href={url(team.id, review.id)}
            >
              <span className="df-tile">
                <Cloud />
              </span>
              <div className="df-grow">
                <strong>{review.name}</strong>
                <small>
                  {review.service} · v{review.versions} ·{" "}
                  {runCount(review.runs)}
                </small>
                <small>
                  {review.updatedBy} · {when(review.updatedAt)}
                </small>
              </div>
              <ChevronRight />
            </a>
          ))}
        </div>
      ) : (
        <section className="df-panel df-stack team-empty">
          <Cloud />
          <h2>No shared reviews yet</h2>
          <p>
            {editable
              ? "Start in Local reviews. Approve your checks there, then choose Share local review here."
              : "Your team’s reviews will appear here when an editor shares one."}
          </p>
          <a href="#reviews">Local reviews →</a>
        </section>
      )}
      {share && editable && (
        <Publish team={detail} files={files} close={() => show(false)} />
      )}
    </>
  );
}
function Publish({
  team,
  files,
  close,
}: {
  team: TeamDetail;
  files: CaseFile[];
  close: () => void;
}) {
  const [chosen, pick] = useState(files[0]?.id ?? ""),
    [confirmed, confirm] = useState(false);
  const file = files.find((f) => f.id === chosen);
  const json = JSON.stringify(file);
  const bytes = file ? new TextEncoder().encode(json).length : 0;
  const existing = team.reviews.find((r) => r.id === file?.id);
  const publish = useMutation(teamApi.publish),
    { error, busy, run } = useOperation();
  return (
    <Modal title="Share local review" icon={CloudUpload} close={close}>
      <div className="df-dialog df-stack">
        {file ? (
          <>
            <label>
              Local review
              <select
                value={chosen}
                onChange={(e) => {
                  pick(e.target.value);
                  confirm(false);
                }}
              >
                {files.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.revisions.at(-1)!.policy.name} · {short(f.id)}
                  </option>
                ))}
              </select>
            </label>
            <p>
              Sharing with <strong>{team.name}</strong> sends{" "}
              {file.revisions.length} approved{" "}
              {file.revisions.length === 1 ? "version" : "versions"} and{" "}
              {runCount(file.runs.length)} to Convex, including every input and
              reviewer label. Subsequent edits in the shared review sync to
              members. Your local copy stays separate.
            </p>
            <details className="df-details">
              <summary>Inspect upload · {Math.ceil(bytes / 1024)} KiB</summary>
              <pre>{pretty(file)}</pre>
            </details>
            {existing && (
              <p>
                This review already exists. Only new entries extending the
                shared history can be added.
              </p>
            )}
            <label className="df-confirm">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => confirm(e.target.checked)}
              />
              I checked this data and approve sharing it with everyone in this
              team.
            </label>
            <ErrorNote>
              {bytes > 262144
                ? "This review exceeds the 256 KiB cloud limit."
                : error}
            </ErrorNote>
            <div className="df-actions">
              <button onClick={close}>Cancel</button>
              <button
                className="primary"
                disabled={!confirmed || busy || bytes > 262144}
                onClick={() =>
                  run(async () => {
                    await publish({
                      teamId: team.id,
                      json,
                      previous: existing?.head ?? null,
                    });
                    go(url(team.id, file.id));
                  })
                }
              >
                Share review
              </button>
            </div>
          </>
        ) : (
          <>
            <p>Approve a local contract or import a review backup first.</p>
            <a href="#reviews">Go to Reviews</a>
          </>
        )}
      </div>
    </Modal>
  );
}

function Members({ team }: { team: TeamDetail }) {
  const { id: teamId } = team;
  const isOwner = team.role === "owner";
  const leaveTeam = useMutation(teamApi.leaveTeam),
    deleteTeam = useMutation(teamApi.deleteTeam),
    invite = useAction(teamApi.invite),
    revoke = useMutation(teamApi.revoke),
    remove = useMutation(teamApi.remove),
    setRole = useMutation(teamApi.setRole);
  const [role, set] = useState<InviteRole>("viewer"),
    [issued, display] = useState<{ link: string; expiresAt: number }>(),
    [copied, note] = useState(false);
  const { run, error, busy } = useOperation();
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const next = Math.min(
      ...team.invites.map((i) => i.expiresAt).filter((t) => t > now),
    );
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(
      () => tick(Date.now()),
      Math.max(0, next - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [team.invites, now]);
  const active = team.invites.filter((i) => i.expiresAt > now);
  const link =
    issued &&
    active.some((i) => i.expiresAt === issued.expiresAt && i.role === role)
      ? issued.link
      : "";
  return (
    <div className="df-form">
      <ErrorNote>{error}</ErrorNote>
      <div className="df-list">
        {team.members.map((m) => (
          <div className="df-row" key={m.id}>
            <Users />
            <div className="df-grow">
              <strong>{m.name}</strong>
              <small>{m.role}</small>
            </div>
            {isOwner && m.role !== "owner" && (
              <div className="df-inline team-row-actions">
                <select
                  value={m.role}
                  aria-label={"Role for " + m.name}
                  disabled={busy}
                  onChange={(e) => {
                    const role = e.target.value as InviteRole;
                    void run(() => setRole({ teamId, memberId: m.id, role }));
                  }}
                >
                  <option value="viewer">Viewer</option>
                  <option value="editor">Editor</option>
                </select>
                <button
                  className="df-remove"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm("Remove " + m.name + " from this team?"))
                      void run(() => remove({ teamId, memberId: m.id }));
                  }}
                >
                  Remove
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      {isOwner && (
        <section className="df-panel df-stack">
          <h2>
            <Link2 />
            Invite a teammate
          </h2>
          <p>
            Viewers read and comment. Editors also share reviews and add runs or
            contract versions. Send the single-use link privately. It expires
            after 24 hours.
          </p>
          <label>
            Invite role
            <select
              value={role}
              onChange={(e) => {
                set(e.target.value as InviteRole);
                display(undefined);
              }}
            >
              <option value="viewer">Viewer</option>
              <option value="editor">Editor</option>
            </select>
          </label>
          <button
            disabled={busy}
            onClick={() =>
              run(async () => {
                const result = await invite({ teamId, role });
                display({
                  link:
                    location.origin +
                    location.pathname +
                    "#join/" +
                    result.token,
                  expiresAt: result.expiresAt,
                });
                note(false);
              })
            }
          >
            <Link2 />
            Create link
          </button>
          {link && (
            <>
              <label>
                Invitation link
                <input
                  readOnly
                  value={link}
                  onFocus={(e) => e.currentTarget.select()}
                />
              </label>
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(link);
                    note(true);
                  } catch {
                    window.alert(
                      "Select the invitation link and copy it manually.",
                    );
                  }
                }}
              >
                {copied ? <Check /> : <Copy />}
                {copied ? "Copied" : "Copy link"}
              </button>
            </>
          )}
          {active.map((i) => (
            <div className="df-split" key={i.id}>
              <small>
                {i.role} · Expires {when(i.expiresAt)}
              </small>
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await revoke({ teamId, inviteId: i.id });
                    display(undefined);
                  })
                }
              >
                Revoke
              </button>
            </div>
          ))}
        </section>
      )}
      <section className="df-panel df-stack">
        <h2>{isOwner ? "Delete team" : "Leave team"}</h2>
        <p>
          {isOwner
            ? "Remove all reviews and other members first. Deleting an empty team also revokes its invitation links."
            : "You will lose access to shared reviews. Your contributions will remain visible to the team."}
        </p>
        <button
          className="df-remove"
          disabled={
            busy ||
            (isOwner && (team.members.length !== 1 || team.reviews.length > 0))
          }
          onClick={() => {
            const question = isOwner
              ? "Delete the empty team “" +
                team.name +
                "” and revoke its links?"
              : "Leave “" +
                team.name +
                "”? You’ll need a new invitation to return.";
            if (window.confirm(question))
              void run(async () => {
                await (isOwner ? deleteTeam : leaveTeam)({ teamId });
                go("#teams");
              });
          }}
        >
          {isOwner ? "Delete empty team" : "Leave team"}
        </button>
      </section>
    </div>
  );
}

function ReviewRoom({
  team,
  reviewId,
}: {
  team: TeamDetail;
  reviewId: string;
}) {
  const teamId = team.id;
  const row = useQuery(teamApi.review, { teamId, reviewId });
  const [checked, verified] = useState<{ file: CaseFile; head: string }>(),
    [problem, fail] = useState(false);
  useEffect(() => {
    if (!row) return;
    const { json, head } = row;
    let active = true;
    readCase(json)
      .then((file) => {
        if (active) verified({ file, head });
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
    };
  }, [row?.head, row?.json]);
  if (problem)
    return (
      <ErrorNote>
        Could not verify this shared review. Reload or contact the owner.
      </ErrorNote>
    );
  if (!row || !checked) return <p role="status">Checking shared history…</p>;
  return <Room team={team} file={checked.file} head={checked.head} row={row} />;
}

function Room({
  team,
  file,
  head,
  row,
}: {
  team: TeamDetail;
  file: CaseFile;
  head: string;
  row: TeamReview;
}) {
  const connection = useConvexConnectionState();
  const ref = { teamId: team.id, reviewId: file.id };
  const publish = useMutation(teamApi.publish),
    comment = useMutation(teamApi.comment),
    remove = useMutation(teamApi.deleteReview);
  const [draft, edit] = useState<{
    file: CaseFile;
    head: string;
    mode: "rules" | "run";
    runId?: string;
  }>();
  const [message, write] = useState(""),
    [selection, select] = useState(""),
    [confirm, show] = useState(false);
  const { error, run, busy } = useOperation();
  const owner = team.role === "owner";
  const canEdit = team.role !== "viewer";
  const last = file.revisions.at(-1)!;
  const current = selection
    ? file.runs.find((x) => x.id === selection)
    : file.runs.findLast((x) => x.revision === last.hash);
  const version =
    file.revisions.find((v) => v.hash === current?.revision) ?? last;

  const save = async (next: CaseFile) => {
    if (!draft) return;
    try {
      await publish({
        teamId: team.id,
        json: JSON.stringify(next),
        previous: draft.head,
      });
      edit(undefined);
      select("");
    } catch (e) {
      throw new Error(friendly(e));
    }
  };
  const back = (
    <button
      className="df-text"
      onClick={() => {
        edit(undefined);
        select("");
      }}
    >
      <ArrowLeft />
      Back to shared review
    </button>
  );
  if (draft && canEdit)
    return (
      <>
        {back}
        {!connection.isWebSocketConnected && (
          <p role="status">Offline. Keep this draft open until sync resumes.</p>
        )}
        {draft.head !== row.head && (
          <ErrorNote>
            Another member has updated this review. Save your inputs elsewhere
            and reopen the latest version.
          </ErrorNote>
        )}
        {draft.mode === "rules" ? (
          <ContractForm
            file={draft.file}
            shared={team.name}
            cancel={() => edit(undefined)}
            save={async (policy) => save(await approve(policy, draft.file))}
          />
        ) : (
          <EvidenceForm
            file={draft.file}
            shared={team.name}
            cancel={() => edit(undefined)}
            candidates={
              draft.file.runs.find((r) => r.id === draft.runId)?.candidates
            }
            save={async (candidates) =>
              save(await evaluate(draft.file, candidates))
            }
          />
        )}
      </>
    );
  return (
    <>
      <a className="team-return" href={url(team.id)}>
        <ArrowLeft />
        {team.name}
      </a>
      <div className="df-title">
        <div>
          <h1>{version.policy.name}</h1>
          <p>
            {version.policy.service} · Shared review ·{" "}
            {runCount(file.runs.length)} · {team.role}
          </p>
        </div>
        <span className="team-sync" role="status">
          {connection.isWebSocketConnected ? <Cloud /> : <CloudOff />}
          {!connection.isWebSocketConnected
            ? "Reconnecting…"
            : connection.hasInflightRequests
              ? "Syncing…"
              : head === row.head
                ? "Synced"
                : "Verifying update…"}
        </span>
      </div>
      <div className="df-split df-tools">
        <div className="df-inline">
          {canEdit && (
            <>
              <button
                className="primary"
                onClick={() =>
                  edit({ file, head, mode: "run", runId: current?.id })
                }
              >
                <Play />
                {current ? "Run again" : "Add evidence"}
              </button>
              <button onClick={() => edit({ file, head, mode: "rules" })}>
                <GitBranch />
                New version
              </button>
            </>
          )}
          <button
            onClick={() =>
              downloadFile(file, "team-review-" + short(file.id) + ".json")
            }
          >
            <Download />
            Export review
          </button>
        </div>
        {!!file.runs.length && (
          <select
            aria-label="Shared run"
            value={selection}
            onChange={(e) => select(e.target.value)}
          >
            <option value="">Latest · v{last.version}</option>
            {file.runs.toReversed().map((r, i) => (
              <option key={r.id} value={r.id}>
                Run {file.runs.length - i} · {stamp(r.createdAt)}
              </option>
            ))}
          </select>
        )}
      </div>
      {version !== last && (
        <p className="df-note">
          Viewing an earlier run. Future edits and checks use v{last.version}.
        </p>
      )}
      <div className="df-panel df-summary">
        <h2>
          <ShieldCheck />
          Contract v{version.version}
        </h2>
        <p>{version.policy.rationale}</p>
        <small>
          Reviewer label · {version.policy.reviewer} ·{" "}
          {stamp(version.approvedAt)}
        </small>
        <details className="df-details">
          <summary>Rules and decision source</summary>
          <p>{version.policy.source || "No source recorded"}</p>
          <RuleList revision={version} />
          <code>{version.hash}</code>
        </details>
      </div>
      <section className="df-panel df-stack team-thread">
        <h2>
          <MessageSquare />
          Discussion ({row.comments.length})
        </h2>
        {row.comments.map((m) => (
          <div className="team-message" key={m.id}>
            <strong>{m.author}</strong>
            <small>{when(m.createdAt)}</small>
            <p>{m.text}</p>
          </div>
        ))}
        <label>
          Comment
          <textarea
            value={message}
            rows={2}
            placeholder="Leave a note for this team"
            maxLength={1000}
            onChange={(e) => write(e.target.value)}
          />
        </label>
        <button
          disabled={!message.trim() || busy}
          onClick={() =>
            run(async () => {
              await comment({ ...ref, text: message });
              // The previous post may finish after a reconnect, mid-draft.
              write((current) => (current === message ? "" : current));
            })
          }
        >
          Post comment
        </button>
        {!confirm && <ErrorNote>{error}</ErrorNote>}
      </section>
      {current && <ResultGrid key={current.id} run={current} />}
      <div className="df-split df-tools df-bottom">
        <a href={url(team.id)}>Return to team</a>
        {owner && (
          <button className="df-remove" onClick={() => show(true)}>
            <Trash2 />
            Delete shared review
          </button>
        )}
      </div>
      {owner && confirm && (
        <Modal
          title="Delete shared review?"
          icon={Trash2}
          close={() => show(false)}
        >
          <div className="df-dialog df-stack">
            <p>
              This removes every version of {last.policy.name}, its evidence and
              comments from {team.name} for all members. Local copies remain.
            </p>
            <ErrorNote>{error}</ErrorNote>
            <div className="df-actions">
              <button onClick={() => show(false)}>Cancel</button>
              <button
                className="df-danger"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await remove({ ...ref, previous: head });
                    go(url(team.id));
                  })
                }
              >
                Delete permanently
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

const statusRef = makeFunctionReference<
  "query",
  { teamId: string },
  { enabled: boolean }
>("sentry:status");
const readRef = makeFunctionReference<
  "action",
  { teamId: string; eventId: string },
  SentryEvidence
>("sentry:read");
function SavedReplay({ start }: { start: Props["start"] }) {
  const [error, fail] = useState(""),
    [busy, lock] = useState(false);
  async function load() {
    lock(true);
    try {
      const res = await fetch(import.meta.env.BASE_URL + "local-replay", {
        headers: { "X-DF-Replay": "1" },
        redirect: "error",
        cache: "no-store",
        credentials: "omit",
      });
      if (!res.ok) throw new Error();
      const { history, context } = await res.json();
      const seed = await reviewReplay(history);
      start({
        ...seed,
        note: "Saved Sentry replay · Intake receipts and the original approval were checked locally. Approve your own rules before comparing the three recorded observations.",
        candidates: seed.candidates.map(({ label, evidence }) => ({
          label,
          evidence: { ...evidence, sentry: context },
        })),
      });
    } catch {
      fail(
        "Could not verify the pinned Sentry replay. Check the local receipt and restart the preview.",
      );
      lock(false);
    }
  }
  return (
    <section className="df-panel df-stack team-replay">
      <h2>
        <Activity />
        Saved Sentry replay
      </h2>
      <p>
        Compare three recorded retries from the development project. Check the
        receipt and shipment count against the Entire decision. Opening the
        replay stays on this device and sends no new events.
      </p>
      <button className="primary" disabled={busy} onClick={() => void load()}>
        {busy ? "Checking replay…" : "Review saved replay"} <ArrowRight />
      </button>
      <ErrorNote>{error}</ErrorNote>
    </section>
  );
}

function SentryImport({
  teamId,
  start,
}: {
  teamId: string;
  start: Props["start"];
}) {
  const enabled = useQuery(statusRef, { teamId });
  const read = useAction(readRef);
  const { run, busy, error } = useOperation();
  const [event, change] = useState(""),
    [data, set] = useState<SentryEvidence>();
  return (
    <>
      {import.meta.env.VITE_LOCAL_REPLAY === "enabled" && (
        <SavedReplay start={start} />
      )}
      <section className="df-panel df-stack">
        <h2>
          <Activity />
          Import a Sentry event
        </h2>
        <p>
          Look up a synthetic error by event ID in the dedicated development
          project. The server keeps only identifiers, timestamps and trace
          links. Business outcomes must come from your test harness.
        </p>
        {enabled === undefined ? (
          <p>Checking connection…</p>
        ) : !enabled.enabled ? (
          <>
            <p className="df-note">
              Live lookup is not configured for this team. Import a sanitized
              JSON export from Local reviews instead.
            </p>
            <a
              href="https://github.com/Xuefeng-Zhu/decision-firewall/blob/main/docs/sentry-event.md"
              rel="noreferrer"
              target="_blank"
            >
              Configure read-only lookup ↗
            </a>
          </>
        ) : (
          <>
            <label>
              Sentry event ID
              <input
                value={event}
                maxLength={32}
                onChange={(e) => {
                  change(e.target.value.trim());
                  set(undefined);
                }}
              />
            </label>
            <button
              disabled={busy || !/^[a-f0-9]{32}$/.test(event)}
              onClick={() =>
                run(async () => set(await read({ teamId, eventId: event })))
              }
            >
              Look up event
            </button>
            <ErrorNote>{error}</ErrorNote>
            {data && (
              <>
                <pre>{pretty(data)}</pre>
                <div className="df-inline">
                  <a
                    target="_blank"
                    href={data.sentry.issueUrl}
                    rel="noreferrer"
                  >
                    Open Sentry issue ↗
                  </a>
                  <button
                    onClick={() =>
                      start({
                        policy: {
                          name:
                            "Investigate Sentry issue " + data.sentry.issueId,
                          service: "",
                          reviewer: "",
                          source: data.sentry.issueUrl,
                          rationale: "",
                          rules: [
                            { path: "trace.errors", op: "count", value: "0" },
                          ],
                        },
                        note: "Sentry lookup supplied a baseline event. Add independent business checks and compare post-repair observations before sharing.",
                        candidates: [
                          { label: "Sentry baseline", evidence: data },
                        ],
                      })
                    }
                  >
                    Create local review <ArrowRight />
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </section>
    </>
  );
}
