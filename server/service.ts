import { captureException } from "@sentry/node";
import { DatabaseSync } from "node:sqlite";
import type { Observation, Variant } from "../shared/model.ts";
import { captureRetry } from "./telemetry.ts";

import { prepareOrders, DuplicateOrderError } from "./orders.ts";

async function readReceipt(response: Response): Promise<Observation["retry"]> {
  const { receipt } = (await response.json()) as { receipt?: string };
  return { status: response.status, receipt: receipt ?? null };
}

export async function observe(
  variant: Variant,
  comparisonId: string = crypto.randomUUID(),
): Promise<Observation> {
  const { proposal, dispatch } = await prepareOrders(variant);
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`CREATE TABLE shipments (
      id INTEGER PRIMARY KEY, order_id TEXT NOT NULL, token TEXT NOT NULL, receipt TEXT NOT NULL
    ) STRICT`);
    const orderId = "ORD-1042";
    const request = new Request(
      `http://orders.invalid/orders/${orderId}/confirm`,
      {
        method: "POST",
        headers: { "Idempotency-Key": "confirm-1042" },
      },
    );

    // Keep the first response for the verifier. The simulated client never receives it.
    const first = await readReceipt(dispatch(db, request));
    const { response, trace } = await captureRetry(
      variant,
      () => {
        try {
          return dispatch(db, request.clone());
        } catch (error) {
          if (!(error instanceof DuplicateOrderError)) throw error;
          captureException(error);
          return Response.json({ error: error.name }, { status: 500 });
        }
      },
      { comparisonId, proposalHash: proposal.hash },
    );

    // Count actual committed rows independently of the service and telemetry.
    const shipments = db
      .prepare("SELECT id, order_id FROM shipments ORDER BY id")
      .all()
      .map((row) => ({
        id: `SHP-${String(row.id).padStart(3, "0")}`,
        orderId: String(row.order_id),
      }));
    return {
      variant,
      proposal,
      orderId,
      first,
      retry: await readReceipt(response),
      shipments,
      trace,
    };
  } finally {
    db.close();
  }
}
