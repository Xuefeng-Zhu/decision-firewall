import type { Candidate } from "./discover-rules.ts";
import type { Policy, Assessment } from "./assessment.ts";
import type { Pull, Check } from "../server/github-public.ts";

export const sampleRepo = "Xuefeng-Zhu/decision-firewall";
export const sampleBranch = "df-acceptance";
export const orderPath = "workload/src/orders/confirm.mjs";
export type Binding = { mode: "order" | "json"; file: string };
export type Decision = {
  id: string;
  repo: string;
  branch: string;
  source: Candidate;
  policy: Policy;
  target: Binding;
  approvedAt: string;
  version: number;
};
export type Report = {
  pull: Pull;
  approval: string;
  checkedAt: string;
  assessment: Assessment;
  observation?: Record<string, unknown> | null;
  reason?: string;
  check?: Check;
  checkError?: string;
  digest?: string;
};
export type Project = {
  repo: string;
  branch: string;
  sha: string;
  warnings: string[];
  scannedAt: string;
  candidates: Candidate[];
  sources: number;
  decisions: Decision[];
  pulls: Pull[];
  reports: Report[];
  lastSync?: string;
  error?: string;
  truncated?: boolean;
  needsReview?: boolean;
  installed?: Record<string, string>;
  preview?: boolean;
};
export type PublicState = { project: Project | null; authenticated: boolean };
export function sourceUrl(repo: string, source: Candidate) {
  const root = "https://github.com/" + repo;
  return source.path === "COMMIT_EDITMSG"
    ? root + "/commit/" + source.sha
    : root +
        "/blob/" +
        source.sha +
        "/" +
        source.path.split("/").map(encodeURIComponent).join("/") +
        "#L" +
        source.line;
}
export const checkName = (id: string) => "Business rules · " + id.slice(0, 12);
export const orderRules = [
  { path: "retry.status", op: "eq", value: "200" },
  { path: "retry.receipt", op: "same", value: "first.receipt" },
  { path: "shipments", op: "count", value: "1" },
] as const;
