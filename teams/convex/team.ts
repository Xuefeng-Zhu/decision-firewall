import {
  actionGeneric,
  mutationGeneric,
  internalMutationGeneric,
  makeFunctionReference,
  queryGeneric,
  type Auth,
  type DataModelFromSchemaDefinition,
  type GenericQueryCtx,
  type MutationBuilder,
  type QueryBuilder,
} from "convex/server";
import { ConvexError, v, type GenericId } from "convex/values";
import schema, { inviteRole } from "./schema";
import { readCase, type CaseFile } from "../../shared/cases";
import { digest } from "../../shared/hash";
import type { InviteRole, TeamSummary, TeamDetail, TeamReview } from "../api";

type Model = DataModelFromSchemaDefinition<typeof schema>;
type Read = Pick<GenericQueryCtx<Model>, "auth" | "db">;
type TeamId = GenericId<"teams">;
const query: QueryBuilder<Model, "public"> = queryGeneric;
const mutation: MutationBuilder<Model, "public"> = mutationGeneric;
const internal: MutationBuilder<Model, "internal"> = internalMutationGeneric;
const teamId = v.id("teams");
const reviewRef = { teamId, reviewId: v.string() };
const memberRef = { teamId, memberId: v.id("members") };
const limit = {
  teams: 20,
  joined: 8,
  members: 16,
  invites: 10,
  reviews: 20,
  comments: 80,
  bytes: 256 * 1024,
};

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new ConvexError(message);
}

function bounded(value: string, n: number, what: string) {
  const text = value.trim();
  check(
    text.length >= 1 && text.length <= n,
    what + " must contain 1 to " + n + " characters.",
  );
  return text;
}

async function user(auth: Auth) {
  const identity = await auth.getUserIdentity();
  check(identity?.subject, "Sign in with WorkOS first.");
  // Both configured issuers belong to a single WorkOS client. Subject is the
  // stable user ID across the legacy and client-specific issuer formats.
  const display =
    identity.name?.trim() ||
    [identity.givenName, identity.familyName].filter(Boolean).join(" ").trim();
  const suffix = identity.subject.slice(-8);
  return {
    subject: identity.subject,
    name: (display?.slice(0, 64) || "Member") + " · " + suffix,
  };
}
function memberOf(ctx: Read, id: TeamId, subject: string) {
  return ctx.db
    .query("members")
    .withIndex("by_subject", (q) => q.eq("subject", subject).eq("teamId", id))
    .unique();
}
async function membership(
  ctx: Read,
  id: TeamId,
  permission: "read" | "write" | "manage" = "read",
) {
  const who = await user(ctx.auth);
  const member = await memberOf(ctx, id, who.subject);
  check(member, "You do not have access to this team.");
  if (permission === "manage")
    check(member.role === "owner", "Only the team owner can manage this.");
  if (permission === "write")
    check(
      member.role !== "viewer",
      "Only an owner or editor can publish a review.",
    );
  return member;
}
function myTeams(ctx: Read, subject: string) {
  return ctx.db
    .query("members")
    .withIndex("by_subject", (q) => q.eq("subject", subject))
    .take(limit.joined);
}
function roster(ctx: Read, id: TeamId) {
  return ctx.db
    .query("members")
    .withIndex("by_team", (q) => q.eq("teamId", id))
    .take(limit.members);
}
function invitations(ctx: Read, id: TeamId) {
  return ctx.db
    .query("invites")
    .withIndex("by_team", (q) => q.eq("teamId", id))
    .take(limit.invites);
}
function summaries(ctx: Read, id: TeamId) {
  return ctx.db
    .query("reviews")
    .withIndex("by_recent", (q) => q.eq("teamId", id))
    .order("desc")
    .take(limit.reviews);
}
function findReview(ctx: Read, id: TeamId, key: string) {
  return ctx.db
    .query("reviews")
    .withIndex("by_review", (q) => q.eq("teamId", id).eq("reviewId", key))
    .unique();
}
function discussion(ctx: Read, review: GenericId<"reviews">) {
  return ctx.db
    .query("comments")
    .withIndex("by_review", (q) => q.eq("review", review))
    .take(limit.comments);
}

export const list = query({
  args: {},
  handler: async (ctx): Promise<TeamSummary[]> => {
    const me = await user(ctx.auth);
    const memberships = await myTeams(ctx, me.subject);
    return Promise.all(
      memberships.map(async ({ teamId: id, role }) => {
        const team = await ctx.db.get("teams", id);
        check(team, "Team unavailable.");
        return { id, name: team.name, role };
      }),
    );
  },
});
export const detail = query({
  args: { teamId },
  handler: async (ctx, { teamId: id }): Promise<TeamDetail> => {
    const { role } = await membership(ctx, id);
    const team = await ctx.db.get("teams", id);
    check(team, "Team unavailable.");
    const [members, invites, reviews] = await Promise.all([
      roster(ctx, id),
      role === "owner" ? invitations(ctx, id) : [],
      summaries(ctx, id),
    ]);
    return {
      id,
      name: team.name,
      role,
      members: members.map((m) => ({ id: m._id, name: m.name, role: m.role })),
      invites: invites
        .filter((i) => i.expiresAt > Date.now())
        .map((i) => ({ id: i._id, role: i.role, expiresAt: i.expiresAt })),
      reviews: reviews.map((r) => ({
        id: r.reviewId,
        name: r.name,
        service: r.service,
        updatedAt: r.updatedAt,
        updatedBy: r.updatedBy,
        head: r.head,
        versions: r.versions,
        runs: r.runs,
      })),
    };
  },
});
export const review = query({
  args: reviewRef,
  handler: async (ctx, args): Promise<TeamReview> => {
    await membership(ctx, args.teamId);
    const row = await findReview(ctx, args.teamId, args.reviewId);
    check(row, "Review unavailable.");
    const evidence = await ctx.db.get("evidence", row.evidence);
    check(evidence, "Evidence unavailable.");
    const comments = await discussion(ctx, row._id);
    return {
      json: evidence.json,
      head: row.head,
      comments: comments.map((c) => ({
        id: c._id,
        author: c.author,
        text: c.text,
        createdAt: c._creationTime,
      })),
    };
  },
});
export const create = mutation({
  args: { name: v.string() },
  handler: async (ctx, { name }) => {
    const me = await user(ctx.auth);
    check(
      (await myTeams(ctx, me.subject)).length < limit.joined,
      "This account has reached the team limit.",
    );
    check(
      (await ctx.db.query("teams").take(limit.teams)).length < limit.teams,
      "This deployment has reached its team limit.",
    );
    const id = await ctx.db.insert("teams", {
      name: bounded(name, 80, "Team name"),
    });
    await ctx.db.insert("members", { teamId: id, ...me, role: "owner" });
    return id;
  },
});

export const leaveTeam = mutation({
  args: { teamId },
  returns: v.null(),
  handler: async (ctx, { teamId: id }) => {
    const me = await membership(ctx, id);
    check(me.role !== "owner", "The owner cannot leave this team.");
    await ctx.db.delete("members", me._id);
    return null;
  },
});

// Membership, reviews and invitations are checked in the deletion transaction.
export const deleteTeam = mutation({
  args: { teamId },
  returns: v.null(),
  handler: async (ctx, { teamId: id }) => {
    const owner = await membership(ctx, id, "manage");
    const [members, review, links] = await Promise.all([
      roster(ctx, id),
      ctx.db
        .query("reviews")
        .withIndex("by_review", (q) => q.eq("teamId", id))
        .first(),
      invitations(ctx, id),
    ]);
    check(!review, "Remove all shared reviews before deleting this team.");
    check(
      members.length === 1 && members[0]._id === owner._id,
      "Remove other members before deleting this team.",
    );
    for (const link of links) await ctx.db.delete("invites", link._id);
    await ctx.db.delete("members", owner._id);
    await ctx.db.delete("teams", id);
    return null;
  },
});

// A non-deterministic action generates the bearer value. Only its SHA-256
// digest reaches storage, and only the owner receives the original value.
const saveInvitation = makeFunctionReference<
  "mutation",
  { teamId: TeamId; role: InviteRole; hash: string },
  number
>("team:saveInvite");
export const invite = actionGeneric({
  args: { teamId, role: inviteRole },
  handler: async (ctx, args) => {
    await user(ctx.auth);
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const token = Array.from(bytes, (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
    const expiresAt = await ctx.runMutation(saveInvitation, {
      ...args,
      hash: await digest(token),
    });
    return { token, expiresAt };
  },
});
export const saveInvite = internal({
  args: { teamId, role: inviteRole, hash: v.string() },
  handler: async (ctx, args) => {
    await membership(ctx, args.teamId, "manage");
    const now = Date.now();
    const all = await invitations(ctx, args.teamId);
    const expired = all.filter((i) => i.expiresAt <= now);
    for (const entry of expired) await ctx.db.delete("invites", entry._id);
    check(
      all.length - expired.length < limit.invites,
      "Revoke an active invitation before creating another.",
    );
    const expiresAt = now + 86400000;
    await ctx.db.insert("invites", { ...args, expiresAt });
    return expiresAt;
  },
});
export const join = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const who = await user(ctx.auth);
    const message = "This invitation is invalid, expired or already used.";
    check(/^[a-f0-9]{64}$/.test(token), message);
    const hash = await digest(token);
    const link = await ctx.db
      .query("invites")
      .withIndex("by_hash", (q) => q.eq("hash", hash))
      .unique();
    check(link && link.expiresAt > Date.now(), message);
    check(
      !(await memberOf(ctx, link.teamId, who.subject)),
      "Already a member.",
    );
    check(
      (await myTeams(ctx, who.subject)).length < limit.joined,
      "This account has reached the team limit.",
    );
    check(
      (await roster(ctx, link.teamId)).length < limit.members,
      "This team is full.",
    );
    await ctx.db.insert("members", {
      teamId: link.teamId,
      ...who,
      role: link.role,
    });
    await ctx.db.delete("invites", link._id);
    return link.teamId;
  },
});
export const revoke = mutation({
  args: { teamId, inviteId: v.id("invites") },
  handler: async (ctx, args) => {
    await membership(ctx, args.teamId, "manage");
    const invitation = await ctx.db.get("invites", args.inviteId);
    check(invitation?.teamId === args.teamId, "Invitation unavailable.");
    await ctx.db.delete("invites", args.inviteId);
  },
});
async function manageableMember(
  ctx: Read,
  args: { teamId: TeamId; memberId: GenericId<"members"> },
) {
  await membership(ctx, args.teamId, "manage");
  const member = await ctx.db.get("members", args.memberId);
  check(
    member?.teamId === args.teamId && member.role !== "owner",
    "Choose another team member.",
  );
}
export const remove = mutation({
  args: memberRef,
  handler: async (ctx, args) => {
    await manageableMember(ctx, args);
    await ctx.db.delete("members", args.memberId);
  },
});
export const setRole = mutation({
  args: { ...memberRef, role: inviteRole },
  handler: async (ctx, args) => {
    await manageableMember(ctx, args);
    await ctx.db.patch("members", args.memberId, { role: args.role });
  },
});

async function validate(json: string) {
  check(
    json.length <= limit.bytes &&
      new TextEncoder().encode(json).length <= limit.bytes,
    "Cloud reviews must fit in 256 KiB.",
  );
  try {
    return await readCase(json);
  } catch {
    throw new ConvexError(
      "The review failed verification. Check the approval history, evidence and results.",
    );
  }
}

function extendsHistory(before: CaseFile, next: CaseFile) {
  return (
    next.revisions.length + next.runs.length >
      before.revisions.length + before.runs.length &&
    before.revisions.every((r, i) => next.revisions[i]?.hash === r.hash) &&
    before.runs.every((r, i) => next.runs[i]?.hash === r.hash)
  );
}

export const publish = mutation({
  args: { teamId, json: v.string(), previous: v.union(v.string(), v.null()) },
  handler: async (ctx, { teamId: id, json, previous }) => {
    const member = await membership(ctx, id, "write");
    const file = await validate(json);
    const old = await findReview(ctx, id, file.id);
    check(
      (old?.head ?? null) === previous,
      "The shared review changed. Open the latest copy before publishing.",
    );
    const head = await digest(file);
    const policy = file.revisions.at(-1)!.policy;
    const data = {
      teamId: id,
      reviewId: file.id,
      name: policy.name,
      service: policy.service,
      head,
      versions: file.revisions.length,
      runs: file.runs.length,
      updatedBy: member.name,
      updatedAt: Date.now(),
    };
    const clean = JSON.stringify(file);
    if (old) {
      const stored = await ctx.db.get("evidence", old.evidence);
      check(stored, "Evidence unavailable.");
      check(
        extendsHistory(JSON.parse(stored.json), file),
        "Only a new approval or run can extend this review. Reopen the team copy.",
      );
      await ctx.db.patch("evidence", old.evidence, { json: clean });
      await ctx.db.patch("reviews", old._id, data);
    } else {
      check(
        (await summaries(ctx, id)).length < limit.reviews,
        "This team has reached its review limit.",
      );
      const evidence = await ctx.db.insert("evidence", { json: clean });
      await ctx.db.insert("reviews", { ...data, evidence });
    }
    return head;
  },
});

export const comment = mutation({
  args: { ...reviewRef, text: v.string() },
  handler: async (ctx, args) => {
    const member = await membership(ctx, args.teamId);
    const row = await findReview(ctx, args.teamId, args.reviewId);
    check(row, "Review unavailable.");
    check(
      (await discussion(ctx, row._id)).length < limit.comments,
      "This review has reached its comment limit.",
    );
    await ctx.db.insert("comments", {
      review: row._id,
      author: member.name,
      text: bounded(args.text, 1000, "Comment"),
    });
  },
});

export const deleteReview = mutation({
  args: { ...reviewRef, previous: v.string() },
  handler: async (ctx, args) => {
    await membership(ctx, args.teamId, "manage");
    const row = await findReview(ctx, args.teamId, args.reviewId);
    check(
      row && row.head === args.previous,
      "The shared review changed. Open the latest copy before deleting.",
    );
    for (const entry of await discussion(ctx, row._id))
      await ctx.db.delete("comments", entry._id);
    await ctx.db.delete("evidence", row.evidence);
    await ctx.db.delete("reviews", row._id);
  },
});
