import {
  mutationGeneric,
  queryGeneric,
  type DataModelFromSchemaDefinition,
  type GenericDatabaseReader,
  type MutationBuilder,
  type QueryBuilder,
} from "convex/server";
import { ConvexError } from "convex/values";
import { assertContract, assertRun } from "../shared/verify";
import schema, { contract, run } from "./schema";

type Model = DataModelFromSchemaDefinition<typeof schema>;
const query: QueryBuilder<Model, "public"> = queryGeneric;
const mutation: MutationBuilder<Model, "public"> = mutationGeneric;

async function head(db: GenericDatabaseReader<Model>) {
  const latest = await db
    .query("contracts")
    .withIndex("by_version")
    .order("desc")
    .first();
  return latest?.contract ?? null;
}

// Only these two mutations append to the ledger. Head reads and writes share
// the same Convex transaction, including across simultaneous reviewers.
export const approve = mutation({
  args: { contract },
  handler: async ({ db }, { contract }) => {
    const previous = await head(db);
    if (contract.previous !== (previous?.hash ?? null)) {
      throw new ConvexError("stale contract. Review the latest version.");
    }
    await assertContract(contract, previous);
    await db.insert("contracts", { contract });
  },
});

export const record = mutation({
  args: { run },
  handler: async ({ db }, { run }) => {
    const current = await head(db);
    if (!current || run.contractHash !== current.hash) {
      throw new ConvexError(
        "stale contract. Replay against the latest version.",
      );
    }
    await assertRun(run, current);
    if (!run.results.every((r) => r.observation.proposal))
      throw new ConvexError("New runs require Git evidence.");
    const existing = await db
      .query("runs")
      .withIndex("by_replay", (q) => q.eq("run.id", run.id))
      .first();
    if (existing) throw new ConvexError("Duplicate replay ID.");
    await db.insert("runs", { run });
  },
});

// A single read snapshot keeps the approval chain and all runs consistent.
export const history = query({
  args: {},
  handler: async ({ db }) => {
    const contracts = await db
      .query("contracts")
      .withIndex("by_version")
      .collect();
    const runs = await db.query("runs").order("asc").collect();
    return {
      contracts: contracts.map((row) => row.contract),
      runs: runs.map((row) => row.run),
    };
  },
});
