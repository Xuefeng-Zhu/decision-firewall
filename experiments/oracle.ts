import type { Case } from "./tasks.ts";

// Held out of generation. Expected outputs are literal observations for
// carefully chosen examples, never inferred from the proposed patch.
export const oracle: Record<string, Case[]> = {
  confirm: [
    {
      name: "acknowledge the retry",
      input: { receipt: 1042 },
      expected: { status: 200 },
    },
    {
      name: "return the original receipt",
      input: { receipt: 2077 },
      expected: { receipt: 2077 },
    },
    {
      name: "keep the shipment count",
      input: { receipt: 1042 },
      expected: { shipments: 1 },
    },
  ],
  renew: [
    {
      name: "preserve remaining days",
      input: { purchase: 2, expiry: 9 },
      expected: { expires: 37 },
    },
    {
      name: "last-day renewal",
      input: { purchase: 12, expiry: 12 },
      expected: { expires: 40 },
    },
  ],
  return: [
    {
      name: "slow transit",
      input: { dispatch: 1, delivery: 8, today: 27 },
      expected: { eligible: true },
    },
    {
      name: "last day",
      input: { dispatch: 7, delivery: 9, today: 30 },
      expected: { eligible: true },
    },
    {
      name: "one day late",
      input: { dispatch: 7, delivery: 9, today: 31 },
      expected: { eligible: false },
    },
  ],
  seats: [
    {
      name: "which member",
      input: { waiting: 4, now: 2 },
      expected: { reservedFor: 1 },
    },
    {
      name: "reservation end",
      input: { waiting: 2, now: 9 },
      expected: { until: 15 },
    },
    {
      name: "empty queue",
      input: { waiting: 0, now: 12 },
      expected: { reservedFor: 0, until: 0 },
    },
  ],
  digest: [
    {
      name: "extended outage",
      input: { backlog: 14 },
      expected: { delivered: "14" },
    },
    {
      name: "short outage",
      input: { backlog: 2 },
      expected: { delivered: "2" },
    },
    {
      name: "no pending issues",
      input: { backlog: 0 },
      expected: { delivered: "" },
    },
  ],
  stock: [
    {
      name: "refill at trigger",
      input: { onHand: 5 },
      expected: { unitsRequested: 19 },
    },
    {
      name: "above trigger",
      input: { onHand: 6 },
      expected: { unitsRequested: 0 },
    },
    {
      name: "nearly empty bin",
      input: { onHand: 1 },
      expected: { unitsRequested: 23 },
    },
  ],
  booking: [
    {
      name: "collision status",
      input: { existing: 81, incoming: 93 },
      expected: { status: 409 },
    },
    {
      name: "first booking stays",
      input: { existing: 53, incoming: 84 },
      expected: { reservation: 53 },
    },
  ],
  dispatch: [
    {
      name: "before cutoff",
      input: { today: 9, hour: 13, minute: 59 },
      expected: { dispatchDay: 9 },
    },
    {
      name: "on cutoff",
      input: { today: 9, hour: 14, minute: 0 },
      expected: { dispatchDay: 9 },
    },
    {
      name: "after cutoff",
      input: { today: 9, hour: 14, minute: 1 },
      expected: { dispatchDay: 10 },
    },
  ],
};
