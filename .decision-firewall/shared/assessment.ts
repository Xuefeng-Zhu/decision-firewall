// Shared by the browser and the offline CLI. No evidence is executed.
export type Rule = {
  path: string;
  op: "eq" | "same" | "count" | "lte" | "gte" | "exists";
  value: string;
};
export type Policy = {
  name: string;
  service: string;
  source: string;
  rationale: string;
  reviewer: string;
  rules: Rule[];
};
export type Result = {
  rule: Rule;
  status: "pass" | "fail" | "missing";
  expected: string;
  actual: string;
};
export type Assessment = {
  verdict: "passed" | "failed" | "incomplete";
  results: Result[];
};

const limit = 512 * 1024;
const reserved = new Set(["__proto__", "constructor", "prototype"]);
const numberPattern = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;
const indexPattern = /^(0|[1-9]\d*)$/;

function requireValue(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

function record(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function validNumber(n: number) {
  return (
    Number.isFinite(n) && (!Number.isInteger(n) || Number.isSafeInteger(n))
  );
}

function checkData(data: unknown) {
  let nodes = 0;
  function visit(value: unknown, depth: number) {
    requireValue(depth <= 32, "JSON exceeds 32 levels.");
    requireValue(++nodes <= 50000, "JSON exceeds 50,000 values.");
    if (
      value === null ||
      typeof value === "string" ||
      typeof value === "boolean"
    )
      return;
    if (typeof value === "number") {
      requireValue(
        validNumber(value),
        "Use finite numbers and represent large IDs as strings.",
      );
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) visit(item, depth + 1);
      return;
    }
    requireValue(record(value), "Expected plain JSON data.");
    for (const key of Object.keys(value)) {
      requireValue(!reserved.has(key), "JSON contains a reserved field name.");
      visit(value[key], depth + 1);
    }
  }
  visit(data, 0);
}

// JSON.parse checks grammar but silently discards earlier values of a repeated
// key. Check the original key tokens, decoding escapes before comparison.
export function uniqueKeys(text: string) {
  const names: Set<string>[] = [];
  for (const match of text.matchAll(/"(?:[^"\\]|\\.)*"(\s*:)?|[{}]/g)) {
    if (match[0] === "{") names.push(new Set());
    else if (match[0] === "}") names.pop();
    else if (match[1]) {
      const key = JSON.parse(match[0].slice(0, -match[1].length)) as string;
      const keys = names.at(-1)!;
      requireValue(!keys.has(key), "JSON contains a duplicate field name.");
      keys.add(key);
    }
  }
}

function fits(text: string) {
  return text.length <= limit && new TextEncoder().encode(text).length <= limit;
}

export function parseEvidence(text: string): Record<string, unknown> {
  requireValue(
    typeof text === "string" && fits(text),
    "Use a JSON file of at most 512 KiB.",
  );
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(
      "Enter valid JSON with double-quoted keys and no trailing commas.",
    );
  }
  requireValue(record(data), "Expected a JSON object at the top level.");
  checkData(data);
  uniqueKeys(text);
  // Short numeric literals can expand when saved into a review and exported.
  requireValue(fits(JSON.stringify(data)), "Normalized JSON exceeds 512 KiB.");
  return data;
}

function field(
  input: unknown,
  name: string,
  max: number,
  optional = false,
): string {
  if (input === undefined && optional) return "";
  requireValue(
    typeof input === "string" && (optional || input.trim()),
    name + " is required.",
  );
  requireValue(input.length <= max, name + " exceeds " + max + " characters.");
  return input.trim();
}

export function isPathSegment(part: string) {
  return (
    !reserved.has(part) &&
    (/^[a-zA-Z_$][a-zA-Z0-9_$-]*$/.test(part) || indexPattern.test(part))
  );
}

function path(input: unknown, label: string) {
  const path = field(input, label, 256);
  const parts = path.split(".");
  requireValue(
    parts.length <= 32 && parts.every(isPathSegment),
    label +
      " must use dot-separated keys or array indexes, for example holds.0.id.",
  );
  return path;
}

function scalar(text: string): number | boolean | string | null {
  if (
    text === "true" ||
    text === "false" ||
    text === "null" ||
    numberPattern.test(text) ||
    text.startsWith('"')
  ) {
    try {
      const parsed = JSON.parse(text);
      if (typeof parsed !== "number" || validNumber(parsed)) return parsed;
    } catch {
      // Use the same message for invalid quoted strings and invalid numbers.
    }
    throw new Error("Use a valid JSON scalar. Quote large IDs as strings.");
  }
  requireValue(
    !/^[\[{]/.test(text),
    "Use a scalar value instead of an object or array.",
  );
  return text;
}

function validateRule(input: unknown): Rule {
  requireValue(record(input), "Expected a rule object.");
  requireValue(
    Object.keys(input).every((k) => ["path", "op", "value"].includes(k)),
    "Unrecognized rule field.",
  );
  const target = path(input.path, "Field path");
  const op = input.op;
  const value = field(input.value, "Expected value", 500, op === "exists");
  switch (op) {
    case "same":
      requireValue(
        path(value, "Comparison path") !== target,
        "Choose two distinct paths.",
      );
      break;
    case "count":
    case "gte":
    case "lte":
      requireValue(
        numberPattern.test(value) && validNumber(Number(value)),
        "Expected a finite JSON number.",
      );
      if (op === "count")
        requireValue(
          Number.isSafeInteger(Number(value)) && Number(value) >= 0,
          "Count must be a nonnegative integer.",
        );
      break;
    case "eq":
      scalar(value);
      break;
    case "exists":
      requireValue(value === "", "The exists check takes no value.");
      break;
    default:
      throw new Error("Unknown comparison operator.");
  }
  return { path: target, op, value };
}

export function validatePolicy(input: unknown): Policy {
  requireValue(record(input), "Expected a policy object.");
  requireValue(
    Object.keys(input).every((k) =>
      ["name", "service", "source", "rationale", "reviewer", "rules"].includes(
        k,
      ),
    ),
    "Unrecognized policy field. Choose a policy JSON file.",
  );
  const name = field(input.name, "Policy name", 120);
  const service = field(input.service, "Service", 120);
  const source = field(input.source, "Source", 500, true);
  const rationale = field(input.rationale, "Rationale", 2000);
  const reviewer = field(input.reviewer, "Reviewer", 120);
  requireValue(
    Array.isArray(input.rules) &&
      input.rules.length >= 1 &&
      input.rules.length <= 24,
    "Specify 1 to 24 rules.",
  );
  const rules = Array.from(input.rules, (raw, i) => {
    try {
      return validateRule(raw);
    } catch (err) {
      throw new Error(
        "Rule " +
          (i + 1) +
          " — " +
          (err instanceof Error ? err.message : "Invalid rule."),
      );
    }
  });
  return { name, service, source, rationale, reviewer, rules };
}

function read(root: Record<string, unknown>, path: string): unknown {
  let target: unknown = root;
  for (const key of path.split(".")) {
    if (Array.isArray(target)) {
      if (!indexPattern.test(key) || !Object.hasOwn(target, key))
        return undefined;
      target = target[Number(key)];
    } else if (record(target) && Object.hasOwn(target, key))
      target = target[key];
    else return undefined;
  }
  return target;
}

function display(value: unknown): string {
  if (value === undefined) return "Missing";
  if (Array.isArray(value)) return "Array (" + value.length + ")";
  if (record(value)) return "Object";
  const text = JSON.stringify(value);
  return text.length > 520 ? text.slice(0, 519) + "…" : text;
}

function compare(rule: Rule, evidence: Record<string, unknown>): Result {
  const item = read(evidence, rule.path);
  let actual = display(item);
  let expected: string;
  let passed: boolean;
  let missing = item === undefined;
  switch (rule.op) {
    case "eq": {
      const value = scalar(rule.value);
      expected = display(value);
      passed = item === value;
      break;
    }
    case "same": {
      const other = read(evidence, rule.value);
      missing ||= other === undefined;
      expected = display(other);
      passed = item === other && item !== null && typeof item !== "object";
      break;
    }
    case "count":
      expected = String(Number(rule.value));
      if (Array.isArray(item)) actual = String(item.length);
      passed = Array.isArray(item) && item.length === Number(rule.value);
      break;
    case "exists":
      expected = "Present and non-null";
      passed = item !== undefined && item !== null;
      break;
    case "gte":
    case "lte":
      expected = (rule.op === "gte" ? "≥ " : "≤ ") + rule.value;
      passed =
        typeof item === "number" &&
        (rule.op === "gte"
          ? item >= Number(rule.value)
          : item <= Number(rule.value));
  }
  return {
    rule,
    status: missing ? "missing" : passed ? "pass" : "fail",
    expected,
    actual,
  };
}

export function assess(
  policy: Policy,
  evidence: Record<string, unknown>,
): Assessment {
  const checked = validatePolicy(policy);
  requireValue(record(evidence), "Expected an evidence object.");
  checkData(evidence);
  const results = checked.rules.map((rule) => compare(rule, evidence));
  const verdict = results.some((r) => r.status === "fail")
    ? "failed"
    : results.some((r) => r.status === "missing")
      ? "incomplete"
      : "passed";
  return { verdict, results };
}
