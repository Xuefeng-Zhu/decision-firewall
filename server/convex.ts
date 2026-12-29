import { ConvexHttpClient } from "convex/browser";
import { makeFunctionReference } from "convex/server";
import type { Contract, History, Run, Store } from "../shared/model.ts";

const history = makeFunctionReference<"query", Record<string, never>, History>(
  "ledger:history",
);
const approve = makeFunctionReference<"mutation", { contract: Contract }, null>(
  "ledger:approve",
);
const record = makeFunctionReference<"mutation", { run: Run }, null>(
  "ledger:record",
);

export function convexStore(url: string): Store {
  if (!/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(url)) {
    throw new Error("Only loopback Convex is supported.");
  }
  const client = new ConvexHttpClient(url, {
    logger: false,
    fetch: (input, init) =>
      fetch(input, {
        ...init,
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      }),
  });
  return {
    history: () => client.query(history, {}),
    async approve(contract) {
      await client.mutation(approve, { contract });
    },
    async record(run) {
      await client.mutation(record, { run });
    },
  };
}
