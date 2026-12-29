import { parseEvidence, validatePolicy, type Rule } from "./assessment.ts";

export type HistorySource = { path: string; sha: string; text: string };
export type Candidate = {
  id: string;
  title: string;
  quote: string;
  path: string;
  line: number;
  sha: string;
  rules: Rule[];
  checkpoint?: string;
  conflict?: boolean;
};

type Passage = {
  quote: string;
  line: number;
  checkpoint?: string;
  title?: string;
};

// Extract user-supplied text only. Do not import approval, author or test
// metadata, or replace the public repository SHA with the embedded demo SHA.
function* passages(source: HistorySource): Generator<Passage> {
  const { path, text } = source;
  if (/\.json$/i.test(path)) {
    let data;
    try {
      data = parseEvidence(text);
    } catch {
      return;
    }
    const { rationale, title, checkpoint } = data;
    if (typeof rationale !== "string") return;
    const start = text.indexOf('"rationale"');
    const index = text.indexOf(JSON.stringify(rationale), start);
    if (start < 0 || index < 0) return;
    yield {
      quote: rationale,
      title: typeof title === "string" ? title : undefined,
      line: text.slice(0, index).split("\n").length,
      checkpoint:
        typeof checkpoint === "string" &&
        /^(?:[a-f0-9]{12}|[0-7][0-9A-HJKMNP-TV-Z]{25})$/i.test(checkpoint)
          ? checkpoint
          : undefined,
    };
    return;
  }
  let fence = "";
  let skip = false;
  let comment = false;
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    let quote = lines[i].trim();
    if (!quote || quote.length > 4096) continue;
    if (/\.jsonl$/i.test(path)) {
      try {
        const row = parseEvidence(quote);
        if (row.role === "user" && typeof row.content === "string")
          yield { line: i + 1, quote: row.content };
      } catch {
        // Other records remain independently addressable by line number.
      }
      continue;
    }
    if (comment || quote.includes("<!--")) {
      comment = !quote.includes("-->");
      continue;
    }
    if (fence) {
      if (quote.startsWith(fence)) fence = "";
      continue;
    }
    const open = quote.match(/^(?:`{3,}|~{3,})/);
    if (open) {
      fence = open[0];
      continue;
    }
    if (
      /\.mdx?$/i.test(path) &&
      /^(?:status\s*:\s*|#{1,6}\s+status\s+)?(?:rejected|superseded|withdrawn|deprecated|draft|proposed)\b/i.test(
        quote.replace(/\*/g, ""),
      )
    )
      return;
    if (quote.startsWith("#")) {
      skip =
        /\b(?:commentary|rejected|superseded|examples?|alternatives?)\b/i.test(
          quote,
        );
      continue;
    }
    if (skip || quote.startsWith(">")) continue;

    // Keep a wrapped retry clause together, including its following
    // one-shipment requirement. Quote the exact original span.
    const line = i + 1;
    while (/\bretr(?:y|ies|ied)\b/i.test(quote) && quote.length < 1600) {
      const next = lines[i + 1]?.trim();
      if (!next || next.length > 1600) break;
      const wrapped =
        !/[.!?]$/.test(quote) &&
        /^(?:[1-5]\d{2}|and|must|return|reuse|preserve|keep|with|the|original|same|exactly|once|shipment|receipt|HTTP)\b/i.test(
          next,
        );
      const follow = /^Keep (?:exactly|only) (?:one|1) shipment\b/i.test(next);
      if (!wrapped && !follow) break;
      i++;
      quote = lines
        .slice(line - 1, i + 1)
        .join("\n")
        .trim();
    }
    yield { quote, line };
  }
}

// Only map a comparison when both the evidence path and its relationship
// are explicit. Use the same path, number and scalar checks as the evaluator.
function comparison(text: string): Rule | undefined {
  const match = text.match(
    /^([\w$.-]+)(?:\s+must\s+(not exceed|be at most|be at least|equal|be|match|have exactly)\s+|\s*(<=|>=|={1,3})\s*)("[^"]{1,120}"|[\w$.-]+?)(?:\s+items?)?\.?$/i,
  );
  if (!match) return;
  const [, path, words, symbol, value] = match;
  const operator = (words || symbol).toLowerCase();
  const op = ["<=", "be at most", "not exceed"].includes(operator)
    ? "lte"
    : [">=", "be at least"].includes(operator)
      ? "gte"
      : operator === "have exactly"
        ? "count"
        : operator === "match"
          ? "same"
          : "eq";
  if (
    op === "eq" &&
    !/^(?:"[^"]*"|-?\d+(?:\.\d+)?|true|false|null)$/.test(value)
  )
    return;
  try {
    return validatePolicy({
      name: "Draft",
      service: "Unknown",
      reviewer: "Pending",
      rationale: text,
      rules: [{ path, op, value }],
    }).rules[0];
  } catch {
    return;
  }
}

function interpret(quote: string) {
  const clause = quote
    .replace(/^(?:[-*+] |\d+\. )?(?:(?:rule|invariant|decision):\s*)?/i, "")
    .replace(/^`([\w$.-]+)`/, "$1")
    .trim();
  const text = clause.replace(/\s+/g, " ");
  if (
    !text ||
    text.includes("?") ||
    /\b(?:maybe|could|tentative|example|revert(?:ed)?|rejected|superseded|deprecated|no longer|used to|should we|instead of|proposed)\b/i.test(
      text,
    )
  )
    return;
  const explicit = comparison(clause);
  if (explicit) return { title: text.replace(/\.$/, ""), rules: [explicit] };

  const rules: Rule[] = [];
  const ambiguous =
    /\b(?:not|never|cannot|unless|except|may|either|or|might|instead)\b|n't\b/i.test(
      text,
    );
  const retry =
    /\b(?:retr(?:y|ies|ied|ying)|idempoten(?:cy|t)|duplicate request)\b/i.test(
      text,
    );
  const single =
    /\b(?:exactly|only) (?:one|1) shipment\b|\b(?:one|1) shipment per order\b|\bship (?:exactly |only )?once\b/i.test(
      text,
    );
  const receipt =
    /\b(?:return|reuse|keep|preserve)\b[^.;]{0,60}\b(?:same|original|first) receipt\b/i.test(
      text,
    );
  const order = /\b(?:orders?|shipments?|receipts?)\b/i.test(text);
  if (order && (retry || single) && !ambiguous) {
    const status = text.match(
      /\b(?:must |always )?return HTTP ([1-5]\d{2})\b/i,
    );
    if (retry && status)
      rules.push({ path: "retry.status", op: "eq", value: status[1] });
    if (receipt && retry)
      rules.push({ path: "retry.receipt", op: "same", value: "first.receipt" });
    if (single) rules.push({ path: "shipments", op: "count", value: "1" });
    if (rules.length)
      return {
        title: single
          ? "One shipment per order"
          : "Order confirmation on retry",
        rules,
      };
  }
  if (
    retry &&
    /\b(?:hold|reserve) credits (?:only |exactly )?once\b/i.test(text) &&
    !ambiguous
  ) {
    if (/\breuse the original reservation\b/i.test(text))
      rules.push({
        path: "retry.reservationId",
        op: "same",
        value: "original.reservationId",
      });
    rules.push({ path: "holds", op: "count", value: "1" });
    return { title: "Reserve credits once", rules };
  }

  // No field-to-field numeric inequalities or implicit units in the
  // evaluator. A reviewer must map unsupported constraints explicitly.
  if (
    /\b(?:orders?|ship(?:ments?)?|refunds?|payments?|paid|charges?|credits?|reservations?|discounts?|coupons?|renewals?|subscriptions?|balances?|invoices?|receipts?)\b/i.test(
      text,
    ) &&
    /\b(?:must|cannot|never|shall|at most|at least|exactly|do not|only once)\b|[<>]=/i.test(
      text,
    )
  )
    return { title: text.replace(/\.$/, ""), rules };
}

function conflicting(a: Rule, b: Rule) {
  if (a.path !== b.path) return false;
  if (a.op === b.op)
    return (
      (a.op === "eq" || a.op === "count") &&
      a.value !== b.value &&
      Number(a.value) !== Number(b.value)
    );
  if (
    !["eq", "gte", "lte"].includes(a.op) ||
    !["eq", "gte", "lte"].includes(b.op)
  )
    return false;
  const lower = a.op === "gte" || b.op === "lte" ? a : b;
  const upper = lower === a ? b : a;
  return Number(lower.value) > Number(upper.value);
}

/** Deterministic suggestions only. No repository text is executed. */
export function discoverRules(sources: HistorySource[]): Candidate[] {
  const results: Candidate[] = [];
  const normalize = (q: string) =>
    q
      .replace(/^[-*+] /, "")
      .replace(/\s+/g, " ")
      .trim();
  for (const source of sources) {
    const { path, sha } = source;
    if (
      !path ||
      !/^[0-9a-f]{40}$/i.test(sha) ||
      source.text.length > 512 * 1024
    )
      continue;
    for (const { quote, line, title, checkpoint } of passages(source)) {
      if (quote.length > 1600) continue;
      const draft = interpret(quote);
      if (!draft) continue;
      // A user prompt often wraps the exact recorded decision with
      // instructions. Prefer the pinned decision over its longer prompt.
      const key = normalize(quote);
      const duplicate = results.findIndex((item) => {
        const existing = normalize(item.quote);
        return (
          key === existing ||
          (draft.rules.length > 0 &&
            ((item.checkpoint && key.includes(existing)) ||
              (checkpoint && existing.includes(key))) &&
            JSON.stringify(item.rules) === JSON.stringify(draft.rules))
        );
      });
      if (duplicate >= 0 && (results[duplicate].checkpoint || !checkpoint))
        continue;
      const candidate: Candidate = {
        id: encodeURIComponent(path) + ":" + line + ":" + sha,
        title: title?.trim() || draft.title,
        quote,
        path,
        line,
        sha,
        rules: draft.rules,
      };
      if (candidate.title.length > 120)
        candidate.title = candidate.title.slice(0, 119) + "…";
      if (checkpoint) candidate.checkpoint = checkpoint;
      if (duplicate >= 0) results[duplicate] = candidate;
      else results.push(candidate);
      if (results.length >= 100) break;
    }
    if (results.length >= 100) break;
  }
  for (const [index, candidate] of results.entries()) {
    for (const previous of results.slice(0, index)) {
      if (
        candidate.rules.some((rule) =>
          previous.rules.some((other) => conflicting(rule, other)),
        )
      )
        candidate.conflict = previous.conflict = true;
    }
  }
  return results;
}
