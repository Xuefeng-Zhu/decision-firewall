import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const contract = v.object({
  decision: v.object({
    proof: v.optional(
      v.object({
        sessionId: v.string(),
        commit: v.string(),
        checkpointCommit: v.string(),
        checkpointRef: v.string(),
        transcriptSha256: v.string(),
        transcriptExcerpt: v.string(),
        agent: v.string(),
        model: v.string(),
        decisionPath: v.string(),
        editPath: v.string(),
        editCommit: v.string(),
        editBlobSha256: v.string(),
      }),
    ),
    source: v.union(v.literal("sample"), v.literal("entire")),
    checkpoint: v.string(),
    title: v.string(),
    rationale: v.string(),
    recordedAt: v.string(),
  }),
  reviewer: v.string(),
  note: v.string(),
  expectations: v.object({
    status: v.literal(200),
    sameReceipt: v.literal(true),
    shipments: v.literal(1),
    lookupSpan: v.literal("order.lookup"),
    requiredSpan: v.literal("receipt.reuse"),
    traceRule: v.literal("ordered-clean-pair-v1"),
  }),
  version: v.number(),
  previous: v.union(v.string(), v.null()),
  approvedAt: v.string(),
  hash: v.string(),
});

const response = v.object({
  status: v.number(),
  receipt: v.union(v.string(), v.null()),
});
const observation = v.object({
  proposal: v.optional(
    v.object({
      variant: v.union(
        v.literal("broken"),
        v.literal("quiet"),
        v.literal("fixed"),
      ),
      path: v.string(),
      baseBlob: v.string(),
      resultBlob: v.string(),
      before: v.string(),
      after: v.string(),
      diff: v.string(),
      baseHash: v.string(),
      resultHash: v.string(),
      diffHash: v.string(),
      hash: v.string(),
    }),
  ),
  variant: v.union(v.literal("broken"), v.literal("quiet"), v.literal("fixed")),
  orderId: v.string(),
  first: response,
  retry: response,
  shipments: v.array(v.object({ id: v.string(), orderId: v.string() })),
  trace: v.object({
    id: v.string(),
    startedAt: v.string(),
    correlation: v.optional(
      v.object({
        comparisonId: v.string(),
        intake: v.optional(v.array(v.number())),
        proposalHash: v.string(),
        transactionId: v.string(),
        rootSpanId: v.string(),
      }),
    ),
    transaction: v.string(),
    durationMs: v.number(),
    spans: v.array(
      v.object({
        name: v.string(),
        startMs: v.number(),
        durationMs: v.number(),
        status: v.union(v.literal("ok"), v.literal("error")),
      }),
    ),
    errors: v.array(
      v.object({
        eventId: v.string(),
        type: v.string(),
        message: v.string(),
        traceId: v.string(),
      }),
    ),
  }),
});

export const run = v.object({
  id: v.string(),
  contractHash: v.string(),
  performedAt: v.string(),
  results: v.array(
    v.object({
      observation,
      checks: v.array(
        v.object({
          id: v.string(),
          label: v.string(),
          expected: v.string(),
          actual: v.string(),
          passed: v.boolean(),
        }),
      ),
      verdict: v.union(
        v.literal("failed"),
        v.literal("verified"),
        v.literal("inconclusive"),
      ),
    }),
  ),
  hash: v.string(),
});

export default defineSchema({
  contracts: defineTable({ contract }).index("by_version", [
    "contract.version",
  ]),
  runs: defineTable({ run }).index("by_replay", ["run.id"]),
});
