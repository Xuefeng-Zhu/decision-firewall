import { uniqueKeys } from "../shared/assessment.ts";
import type { History } from "../shared/model.ts";
import { assertHistory } from "../shared/verify.ts";
import type { SentryEvidence } from "./sentry-read.ts";

// Validate the order export before making a network request. A local-only
// trace must never be presented as having reached hosted Sentry.
export async function prepareReplay(text: string, eventId: string) {
  const history = JSON.parse(text) as History;
  uniqueKeys(text);
  await assertHistory(history);
  const contract = history.contracts.at(-1),
    run = history.runs[0];
  if (
    history.runs.length !== 1 ||
    !contract?.decision.proof ||
    run.contractHash !== contract.hash
  )
    throw new Error("Expected one approved order replay.");
  const { trace, first, retry, shipments } = run.results[0].observation;
  const link = trace.correlation;
  if (
    !link?.intake ||
    trace.errors.length !== 1 ||
    trace.errors[0].eventId !== eventId ||
    retry.receipt !== null ||
    shipments.some(
      (s) =>
        typeof s.id !== "string" ||
        !/^SHP-[0-9]{3}$/.test(s.id) ||
        s.orderId !== "ORD-1042",
    )
  )
    throw new Error(
      "Expected a matching development intake and baseline error.",
    );
  // Only these fields came from the local order replay. Matching the recorded
  // baseline does not establish that the other transactions were indexed.
  const projection = {
    first: { status: first.status, receipt: first.receipt },
    retry: { status: retry.status, receipt: retry.receipt },
    shipments: shipments.map(({ id, orderId }) => ({ id, orderId })),
    replay: {
      digest: run.hash,
      contract: contract.hash,
      transactionId: link.transactionId,
      comparisonId: run.id,
      proposalHash: link.proposalHash,
      traceId: trace.id,
      eventId,
    },
  };
  return (remote: SentryEvidence) => {
    const { sentry } = remote;
    if (
      sentry.eventId !== eventId ||
      sentry.traceId !== trace.id ||
      sentry.variant !== "broken" ||
      sentry.comparisonId !== run.id ||
      sentry.proposalHash !== link.proposalHash
    )
      throw new Error(
        "The indexed Sentry event does not match the recorded replay.",
      );
    return { ...remote, ...projection };
  };
}
