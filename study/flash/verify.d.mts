export function readEvidence(dir?: string): Map<string, string>;
export function verifyFlash(
  dir?: string,
): Promise<typeof import("./run/report.json")>;
