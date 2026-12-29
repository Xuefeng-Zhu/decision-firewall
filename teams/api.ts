import { makeFunctionReference } from "convex/server";

export type TeamRole = "owner" | "editor" | "viewer";
export type InviteRole = Exclude<TeamRole, "owner">;
export type TeamSummary = { id: string; name: string; role: TeamRole };
export type Member = { id: string; name: string; role: TeamRole };
export type Invite = { id: string; role: InviteRole; expiresAt: number };
export type ReviewSummary = {
  id: string;
  name: string;
  service: string;
  updatedAt: number;
  updatedBy: string;
  head: string;
  versions: number;
  runs: number;
};
export type TeamDetail = TeamSummary & {
  members: Member[];
  invites: Invite[];
  reviews: ReviewSummary[];
};
export type TeamComment = {
  id: string;
  author: string;
  text: string;
  createdAt: number;
};
export type TeamReview = {
  json: string;
  head: string;
  comments: TeamComment[];
};
type Scope = { teamId: string };
type Review = Scope & { reviewId: string };
type MemberRef = Scope & { memberId: string };
export const teamApi = {
  leaveTeam: makeFunctionReference<"mutation", Scope, null>("team:leaveTeam"),
  deleteTeam: makeFunctionReference<"mutation", Scope, null>("team:deleteTeam"),
  deleteReview: makeFunctionReference<
    "mutation",
    Review & { previous: string },
    null
  >("team:deleteReview"),
  list: makeFunctionReference<"query", Record<string, never>, TeamSummary[]>(
    "team:list",
  ),
  detail: makeFunctionReference<"query", Scope, TeamDetail>("team:detail"),
  review: makeFunctionReference<"query", Review, TeamReview>("team:review"),
  create: makeFunctionReference<"mutation", { name: string }, string>(
    "team:create",
  ),
  invite: makeFunctionReference<
    "action",
    Scope & { role: InviteRole },
    { token: string; expiresAt: number }
  >("team:invite"),
  join: makeFunctionReference<"mutation", { token: string }, string>(
    "team:join",
  ),
  revoke: makeFunctionReference<"mutation", Scope & { inviteId: string }, null>(
    "team:revoke",
  ),
  remove: makeFunctionReference<"mutation", MemberRef, null>("team:remove"),
  setRole: makeFunctionReference<
    "mutation",
    MemberRef & { role: InviteRole },
    null
  >("team:setRole"),
  publish: makeFunctionReference<
    "mutation",
    Scope & { json: string; previous: string | null },
    string
  >("team:publish"),
  comment: makeFunctionReference<"mutation", Review & { text: string }, null>(
    "team:comment",
  ),
};
