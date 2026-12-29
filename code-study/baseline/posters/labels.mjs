import { groupKey } from "./group.mjs";
import { cartons } from "./cartons.mjs";

export function report(jobs) {
  const totals = new Map();
  for (const job of jobs) {
    if (!job.approved) continue;
    const key = groupKey(job);
    totals.set(key, (totals.get(key) ?? 0) + job.copies);
  }
  return Array.from(totals, ([key, copies]) => ({
    key,
    copies,
    cartons: cartons(copies),
  }));
}
