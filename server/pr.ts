import { DatabaseSync } from "node:sqlite";
import { isDeepStrictEqual } from "node:util";
import { evaluateOrder } from "../firewall/run.mjs";
import { discoverRules } from "../shared/discover-rules.ts";
import { assess, parseEvidence } from "../shared/assessment.ts";
import {
  checkName,
  type Project,
  type Decision,
  type PublicState,
  type Report,
} from "../shared/pr.ts";
import {
  decide,
  installer,
  digest,
  pendingOrderExample,
  bundle,
  installedManifest,
} from "./pr-install.ts";
import * as github from "./github-public.ts";

type Client = Pick<
  typeof github,
  "scanRepository" | "readText" | "listPulls" | "listChecks"
> &
  Partial<Pick<typeof github, "previousPull">>;
const when = () => new Date().toISOString();
const message = (e: unknown) =>
  e instanceof Error ? e.message.slice(0, 300) : "Unable to read GitHub.";
export const scope = (p: Pick<Project, "repo" | "branch">) =>
  p.repo + ":" + p.branch;
const reportKey = (v: Report) =>
  [v.approval, v.pull.number, v.pull.base, v.pull.head].join(":");

function snapshot(scan: github.RepoScan) {
  const { repo, branch, sha, warnings, sources } = scan;
  return {
    repo,
    branch,
    sha,
    warnings,
    installed: scan.installed ?? {},
    preview: isDeepStrictEqual(
      scan.installed,
      installedManifest(pendingOrderExample()),
    ),
    scannedAt: when(),
    sources: sources.length,
    candidates: discoverRules(sources),
  };
}

// A resolution applies to the conflicting revisions the reviewer saw, not
// to a different conflict against the same unchanged source at a later SHA.
type Approval = Decision & { resolvedSources?: string[] };
function conflicts(p: Project, source: Decision["source"]) {
  const paths = new Set(source.rules.map((rule) => rule.path));
  return p.candidates
    .filter(
      (c) =>
        c.id !== source.id &&
        c.conflict &&
        c.rules.some((r) => paths.has(r.path)),
    )
    .map((c) => c.id)
    .sort();
}
function staleSource(p: Project, active: Approval) {
  const source = p.candidates.find((c) => c.id === active.source.id);
  if (!source)
    return "The approved source is absent from this scan. Review the new decision before relying on earlier results.";
  if (
    !isDeepStrictEqual(source, active.source) ||
    (source.conflict &&
      !isDeepStrictEqual(active.resolvedSources, conflicts(p, source)))
  )
    return "The decision or its conflicts changed. Review the current sources in Rules before checking this pull request.";
}

// One explicit connection at a time. Switching repositories never shares
// approvals. Keep immutable versions and results separate from the scan cache.
export class ReviewHub {
  private db: DatabaseSync;
  private github: Client;
  private pending: Promise<unknown> = Promise.resolve();
  constructor(path: string, client: Client = github) {
    this.github = client;
    this.db = new DatabaseSync(path);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS active (id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS approvals (project TEXT NOT NULL, version INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(project,version));
      CREATE TABLE IF NOT EXISTS reports (project TEXT NOT NULL, revision TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(project,revision));
      CREATE TABLE IF NOT EXISTS checks (project TEXT NOT NULL, revision TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(project,revision));
    `);
  }
  close() {
    this.db.close();
  }
  state(): PublicState {
    const active = this.db.prepare("SELECT data FROM active").get();
    const authenticated = process.env.DF_USE_GH === "1";
    if (!active) return { project: null, authenticated };
    const project = JSON.parse(String(active.data)) as Project;
    const id = scope(project);
    project.decisions = this.db
      .prepare(
        "SELECT data FROM approvals WHERE project=? ORDER BY version DESC LIMIT 30",
      )
      .all(id)
      .map((row) => JSON.parse(String(row.data)));
    project.reports = this.db
      .prepare(
        "SELECT reports.data AS run, checks.data AS remote FROM reports LEFT JOIN checks USING(project,revision) WHERE project=? ORDER BY reports.rowid DESC LIMIT 50",
      )
      .all(id)
      .map((row) => ({
        ...JSON.parse(String(row.run)),
        ...(row.remote ? JSON.parse(String(row.remote)) : {}),
      }));
    if (project.decisions[0])
      project.needsReview = !!staleSource(project, project.decisions[0]);
    return { project, authenticated };
  }
  private save(p: Project) {
    this.db
      .prepare("INSERT OR REPLACE INTO active(id,data) VALUES (1,?)")
      .run(JSON.stringify({ ...p, decisions: [], reports: [] }));
  }
  dispatch(
    input: Record<string, unknown>,
  ): Promise<PublicState | { patch: string }> {
    // Serialize approvals and refreshes on this loopback server. A stale tab
    // cannot update the newly selected repository.
    const result = this.pending.then(() => this.command(input));
    this.pending = result.catch(() => {});
    return result;
  }
  private async command(input: Record<string, unknown>) {
    if (input.action === "connect") {
      if (typeof input.repo !== "string" || typeof input.branch !== "string")
        throw Error("Enter a repository and optional branch.");
      const scan = await this.github.scanRepository(input.repo, input.branch);
      const p: Project = {
        ...snapshot(scan),
        decisions: [],
        pulls: [],
        reports: [],
      };
      this.save(p);
      return await this.sync(this.state().project!);
    }
    const { project: p } = this.state();
    if (
      !p ||
      input.scope !== scope(p) ||
      p.sha !== input.sha ||
      input.version !== (p.decisions[0]?.version ?? 0)
    )
      throw Error("This workspace changed. Reload before continuing.");
    if (input.action === "disconnect") {
      this.db.exec("DELETE FROM active");
      return this.state();
    }
    if (input.action === "approve") {
      const candidate = p.candidates.find((item) => item.id === input.id);
      if (!candidate || !input.approval || typeof input.approval !== "object")
        throw Error("Choose a suggestion from the current scan.");
      const active = p.decisions[0];
      const decision: Approval = decide(
        p.repo,
        p.branch,
        candidate,
        (active?.version ?? 0) + 1,
        input.approval as Parameters<typeof decide>[4],
      );
      if (candidate.conflict)
        decision.resolvedSources = conflicts(p, candidate);
      if (
        active &&
        !staleSource(p, active) &&
        isDeepStrictEqual(decision.policy, active.policy) &&
        isDeepStrictEqual(decision.target, active.target)
      )
        throw Error("That version has already been approved.");
      this.db
        .prepare("INSERT INTO approvals(project,version,data) VALUES (?,?,?)")
        .run(scope(p), decision.version, JSON.stringify(decision));
      return this.sync(this.state().project!);
    }
    if (input.action === "installer" && p.decisions[0]) {
      const warning = staleSource(p, p.decisions[0]);
      if (warning) throw Error(warning);
      const previous = p.preview
        ? pendingOrderExample()
        : p.decisions
            .map(bundle)
            .find((files) =>
              isDeepStrictEqual(installedManifest(files), p.installed),
            );
      if (!previous && Object.keys(p.installed ?? {}).length)
        throw Error(
          "Check files already exist. Review the current installation before replacing it.",
        );
      const patch = installer(p.decisions[0], previous);
      if (!patch) throw Error("This version is already installed.");
      return { patch };
    }
    if (input.action === "sync") return this.sync(p);
    throw Error("Unknown workspace action.");
  }
  private async inspect(active: Decision, pull: github.Pull): Promise<Report> {
    const report: Report = {
      pull,
      approval: active.id,
      checkedAt: when(),
      assessment: { verdict: "incomplete", results: [] },
    };
    const source = await this.github.readText(
      active.repo,
      pull.head,
      active.target.file,
    );
    if (source === null)
      return {
        ...report,
        reason: "The target file is missing at this revision.",
      };
    report.digest = digest(source);
    if (active.target.mode === "order") {
      return { ...report, ...(await evaluateOrder(source, active.policy)) };
    }
    try {
      report.assessment = assess(active.policy, parseEvidence(source));
    } catch {
      report.reason = "The selected file is not a valid JSON object.";
    }
    return report;
  }
  private async sync(p: Project): Promise<PublicState> {
    delete p.error;
    const active = p.decisions[0];
    try {
      const pulls = await this.github.listPulls(p.repo, p.branch);
      p.pulls = pulls.slice(0, 5);
      p.truncated = pulls.length > 5;
      // A PR can outlive its original base. Refresh discovery only on a
      // changed base, and defer checks if the branch moved during the read.
      if (p.pulls.some((pull) => pull.base !== p.sha)) {
        const scan = await this.github.scanRepository(p.repo, p.branch);
        if (
          scope(scan) !== scope(p) ||
          p.pulls.some((pull) => pull.base !== scan.sha)
        )
          throw Error(
            "The base changed during this scan. Refresh to check the latest revision.",
          );
        Object.assign(p, snapshot(scan));
      }
      if (active) {
        const warning = staleSource(p, active);
        if (warning) throw Error(warning);
        const revisions = [...p.pulls];
        if (
          this.github.previousPull &&
          p.pulls.length === 1 &&
          !p.reports.some(
            (r) =>
              r.approval === active.id && r.pull.number === p.pulls[0].number,
          )
        ) {
          try {
            const predecessor = await this.github.previousPull(
              p.repo,
              p.pulls[0],
            );
            if (predecessor) revisions.unshift(predecessor);
          } catch {
            p.warnings = [
              ...new Set([
                ...p.warnings,
                "The previous revision could not be retrieved. Checking the latest head only.",
              ]),
            ];
          }
        }
        for (const pull of revisions) {
          let run = p.reports.find(
            (v) =>
              v.approval === active.id &&
              v.pull.number === pull.number &&
              v.pull.head === pull.head &&
              v.pull.base === pull.base,
          );
          if (!run) {
            try {
              run = await this.inspect(active, pull);
            } catch (err) {
              if (p.pulls.includes(pull)) throw err;
              p.warnings = [
                ...new Set([
                  ...p.warnings,
                  "The previous revision was unavailable. Only the latest head is shown.",
                ]),
              ];
              continue;
            }
            this.db
              .prepare(
                "INSERT OR IGNORE INTO reports(project,revision,data) VALUES(?,?,?)",
              )
              .run(scope(p), reportKey(run), JSON.stringify(run));
          }
          let remote: Pick<Report, "check" | "checkError"> = {};
          try {
            const checks = await this.github.listChecks(p.repo, pull.head);
            remote.check = checks.find(
              (c) => c.sha === pull.head && c.name === checkName(active.id),
            );
          } catch (e) {
            remote.checkError = message(e);
            p.error =
              "Could not refresh GitHub check status. The local assessment is saved separately.";
          }
          this.db
            .prepare(
              "INSERT OR REPLACE INTO checks(project,revision,data) VALUES (?,?,?)",
            )
            .run(scope(p), reportKey(run), JSON.stringify(remote));
        }
      }
      if (!p.error) p.lastSync = when();
    } catch (e) {
      p.error = message(e);
    }
    this.save(p);
    return this.state();
  }
}
