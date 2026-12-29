// Read all retry boundaries on one monotonic timebase. SDKs
// can otherwise round the end of a short span past the next span’s start.
export function timestamp(): [number, number] {
  const ms = performance.timeOrigin + performance.now();
  const seconds = Math.floor(ms / 1000);
  return [seconds, Math.floor((ms - seconds * 1000) * 1e6)];
}
