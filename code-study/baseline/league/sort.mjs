export function compare(a, b) {
  if (a.points !== b.points) return b.points - a.points;
  throw new Error("MissingTieBreak");
}
