import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const inviteRole = v.union(v.literal("editor"), v.literal("viewer"));
const teamId = v.id("teams");
const reviewId = v.string();

export default defineSchema({
  teams: defineTable({ name: v.string() }),
  members: defineTable({
    teamId,
    subject: v.string(),
    name: v.string(),
    role: v.union(v.literal("owner"), inviteRole),
  })
    .index("by_subject", ["subject", "teamId"])
    .index("by_team", ["teamId"]),
  invites: defineTable({
    teamId,
    hash: v.string(),
    role: inviteRole,
    expiresAt: v.number(),
  })
    .index("by_team", ["teamId"])
    .index("by_hash", ["hash"]),
  // Keep the list query small. Subscribe to the full evidence only when opened.
  reviews: defineTable({
    teamId,
    reviewId,
    head: v.string(),
    name: v.string(),
    service: v.string(),
    versions: v.number(),
    runs: v.number(),
    updatedAt: v.number(),
    updatedBy: v.string(),
    evidence: v.id("evidence"),
  })
    .index("by_review", ["teamId", "reviewId"])
    .index("by_recent", ["teamId", "updatedAt"]),
  evidence: defineTable({ json: v.string() }),
  comments: defineTable({
    review: v.id("reviews"),
    author: v.string(),
    text: v.string(),
  }).index("by_review", ["review"]),
});
