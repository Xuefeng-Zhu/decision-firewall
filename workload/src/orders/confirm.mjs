export function confirm(db, request, { step, DuplicateOrderError }) {
  const orderId = new URL(request.url).pathname.split("/")[2];
  const key = request.headers.get("Idempotency-Key");
  const existing = step("order.lookup", () =>
    db
      .prepare(
        "SELECT receipt FROM shipments WHERE order_id = ? AND token = ? ORDER BY id LIMIT 1",
      )
      .get(orderId, key),
  );

  if (existing) {
    return step("receipt.conflict", () => {
      throw new DuplicateOrderError(`Order ${orderId} was already confirmed`);
    });
  }

  const receipt = orderId.replace("ORD-", "RCPT-") + (existing ? "-2" : "");
  step("shipment.create", () =>
    db
      .prepare(
        "INSERT INTO shipments (order_id, token, receipt) VALUES (?, ?, ?)",
      )
      .run(orderId, key, receipt),
  );
  return step("receipt.issue", () => Response.json({ receipt }));
}
