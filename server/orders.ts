import type { DatabaseSync } from "node:sqlite";
import type { Variant } from "../shared/model.ts";
import { materialize } from "./proposals.ts";
import { step } from "./telemetry.ts";

export class DuplicateOrderError extends Error {
  override name = "DuplicateOrderError";
}

type Handler = (
  db: DatabaseSync,
  request: Request,
  api: {
    step: typeof step;
    DuplicateOrderError: typeof DuplicateOrderError;
  },
) => Response;

/** Only the three source-pinned, locally staged programs may run here. */
export async function prepareOrders(variant: Variant) {
  const proposal = materialize(variant);
  // Load the same checked bytes recorded on the observation, after the temporary
  // checkout has been removed. No request data, paths or arbitrary diff inputs.
  const bytes = Buffer.from(proposal.after, "utf8").toString("base64");
  const { confirm }: { confirm: Handler } = await import(
    "data:text/javascript;base64," + bytes
  );
  return {
    proposal,
    dispatch: (db: DatabaseSync, request: Request) =>
      confirm(db, request, { step, DuplicateOrderError }),
  };
}
