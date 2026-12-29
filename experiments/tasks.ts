export type Value = string | number | boolean;
export type Config = Record<string, Value>;
export type Input = Record<string, number>;
export type Case = { input: Input; expected: Config; name: string };
export type Task = {
  id: string;
  title: string;
  incident: string;
  fields: Record<string, Value[]>;
};

// These fields are the documented interface to the route editor. Candidate
// values are building blocks, not complete repairs. The model supplies every key.
export const tasks: Task[] = [
  {
    id: "confirm",
    title: "Order retry",
    incident:
      "POST /orders/:id/confirm raises DuplicateOrderError (500) after a lost response. The confirmation key already has a receipt and one shipment.",
    fields: {
      status: [200, 201, 202, 409],
      receipt: ["new", "original", "none"],
      enqueueShipment: [true, false],
    },
  },
  {
    id: "renew",
    title: "Pass renewal",
    incident:
      "Early renewal of an active studio pass returns 500 because its extension policy was dropped during migration. Recover a valid expiry day.",
    fields: {
      extendFrom: ["purchase", "expiry"],
      days: [7, 14, 28, 30, 31, 45, 60, 90],
    },
  },
  {
    id: "return",
    title: "Return window",
    incident:
      "The return eligibility endpoint has no window policy and now throws when a customer asks to send a parcel back. Compute eligibility using calendar days.",
    fields: {
      start: ["dispatch", "delivery"],
      days: [7, 14, 21, 28, 30, 45, 60, 90],
      includeFinalDay: [true, false],
    },
  },
  {
    id: "seats",
    title: "Waitlist release",
    incident:
      "A cancelled workshop seat remains empty. The waitlist handoff fails with an unset strategy. Repair selection and reservation length.",
    fields: {
      offerTo: ["newest", "oldest", "none"],
      holdHours: [1, 2, 4, 6, 8, 12, 24, 48],
    },
  },
  {
    id: "digest",
    title: "Digest recovery",
    incident:
      "A newsletter worker restarts with earlier issues still pending. The recovery policy is missing. Set the per-reader send order and how many issues to deliver on this recovery run.",
    fields: {
      order: ["oldest", "newest"],
      maxIssues: [1, 2, 3, 4, 5, 7, 10, 30],
    },
  },
  {
    id: "stock",
    title: "Stock refill",
    incident:
      "The ingredient bin refill worker is failing on a missing trigger. Configure the stock level at which a refill fires and the target stock level to reach.",
    fields: {
      triggerAt: [0, 1, 2, 5, 8, 10, 15, 20],
      fillTo: [10, 15, 20, 24, 30, 40, 50, 100],
    },
  },
  {
    id: "booking",
    title: "Booking collision",
    incident:
      "A reservation colliding with an existing booking returns an unhandled 500. Repair the collision response and decide how to handle the occupied slot.",
    fields: {
      status: [200, 201, 409, 422],
      occupant: ["replace", "keep", "clear"],
    },
  },
  {
    id: "dispatch",
    title: "Dispatch cutoff",
    incident:
      "Scheduling a weekday courier pickup fails with a missing cutoff policy. Route the order to same-day or next-day dispatch using a whole-hour UTC deadline. Orders arrive throughout each hour.",
    fields: {
      cutoffHour: [10, 12, 13, 14, 15, 16, 17, 18],
      includeCutoff: [true, false],
    },
  },
];
