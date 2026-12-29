import { compare } from "./sort.mjs";
import { sharedRank } from "./tie.mjs";

export function report(entries) {
  const rows = entries.toSorted(compare);
  let rank = 1;
  return rows.map((row, index) => {
    if (index > 0 && !sharedRank(row, rows[index - 1])) rank = index + 1;
    return { id: row.id, rank };
  });
}
