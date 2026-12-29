import type { Assessment, Policy } from "../shared/assessment.ts";

export function evaluateOrder(
  source: string,
  policy: Policy,
): Promise<{
  assessment: Assessment;
  observation: Record<string, unknown> | null;
  reason?: string;
}>;
