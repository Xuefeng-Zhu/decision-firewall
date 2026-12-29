export function sharedRank(a, b) {
  if (a.points !== b.points) return false;
  throw new Error("MissingRankRule");
}
