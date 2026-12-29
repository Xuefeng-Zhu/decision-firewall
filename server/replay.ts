import type { Contract, History, Store, Run } from "../shared/model.ts";
import { assertHistory, makeRun, variants } from "../shared/verify.ts";
import { observe } from "./service.ts";
import { decisionFor } from "./history.ts";
import { listProposals } from "./proposals.ts";

export async function deliveryApproval(
  data: History,
  requested: string | undefined,
) {
  await assertHistory(data);
  const head = data.contracts.at(-1);
  if (!head?.decision.proof || !requested || head.hash !== requested)
    throw new Error("Current checkpoint approval required.");
  return head;
}

// Identical isolated work and verifier in both transports. The CLI alone can
// enable HTTPS. Neither an upload nor its success is an acceptance predicate.
export async function replay(store: Store, contract: Contract) {
  if (contract.decision.proof) await decisionFor(listProposals()[0]);
  const comparisonId = crypto.randomUUID();
  const observations = [];
  for (const variant of variants)
    observations.push(await observe(variant, comparisonId));
  const run = await makeRun(observations, contract);
  await store.record(run);
  return run;
}

export function receipt(run: Run) {
  return {
    comparisonId: run.id,
    contract: run.contractHash,
    digest: run.hash,
    results: run.results.map(({ observation: o, checks, verdict }) => ({
      variant: o.variant,
      traceId: o.trace.id,
      transactionId: o.trace.correlation?.transactionId,
      errorIds: o.trace.errors.map((e) => e.eventId),
      intake: o.trace.correlation?.intake ?? null,
      original: o.first.receipt,
      retry: o.retry.receipt,
      shipments: o.shipments.length,
      passed: checks.filter((c) => c.passed).length,
      verdict,
    })),
  };
}
