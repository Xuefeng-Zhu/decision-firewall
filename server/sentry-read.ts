// Server-side only. No account discovery, retries, redirects or telemetry writes.
import { uniqueKeys } from "../shared/assessment.ts";

const hosts = {
  global: "sentry.io",
  us: "us.sentry.io",
  de: "de.sentry.io",
};
const slug = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const numericId = /^[1-9][0-9]{0,19}$/;
const hexId = /^(?!0{32}$)[0-9a-f]{32}$/;
const comparison =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const maxBytes = 2 * 1024 * 1024;

type Settings = {
  organization: string;
  projectId: string;
  region: string;
  token: string;
};

export function sentryConfig(
  env: Record<string, string | undefined>,
): Settings {
  const config = {
    organization: env.DF_SENTRY_ORG ?? "",
    projectId: env.DF_SENTRY_PROJECT_ID ?? "",
    region: env.DF_SENTRY_REGION ?? "global",
    token: env.DF_SENTRY_READ_TOKEN ?? "",
  };
  validate(config);
  return config;
}

export class ReadError extends Error {}

function validate(config: Settings) {
  const { organization, projectId, region, token } = config;
  if (
    !slug.test(organization) ||
    !numericId.test(projectId) ||
    !Object.hasOwn(hosts, region) ||
    !/^[!-~]{1,4096}$/.test(token)
  )
    throw new ReadError(
      "Configure a dedicated Sentry development project, region and server-side read token.",
    );
}

function insist(ok: unknown): asserts ok {
  if (!ok)
    throw new ReadError(
      "Expected a matching synthetic development error with a Sentry issue and trace.",
    );
}
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function projectEvent(raw: unknown, config: Settings, eventId: string) {
  insist(
    record(raw) &&
      raw.type === "error" &&
      raw.projectID === config.projectId &&
      raw.eventID === eventId &&
      typeof raw.groupID === "string" &&
      numericId.test(raw.groupID) &&
      record(raw.contexts) &&
      record(raw.contexts.trace) &&
      typeof raw.contexts.trace.trace_id === "string" &&
      hexId.test(raw.contexts.trace.trace_id) &&
      typeof raw.dateCreated === "string" &&
      Number.isFinite(Date.parse(raw.dateCreated)) &&
      Array.isArray(raw.tags),
  );
  const traceId = raw.contexts.trace.trace_id;
  const tags = new Map<string, unknown>();
  for (const tag of raw.tags) {
    insist(record(tag) && typeof tag.key === "string");
    if (
      ![
        "environment",
        "synthetic",
        "variant",
        "df.comparison",
        "df.proposal",
      ].includes(tag.key)
    )
      continue;
    insist(!tags.has(tag.key));
    tags.set(tag.key, tag.value);
  }
  const marker = tags.get("synthetic");
  insist(
    tags.get("environment") === "development" &&
      (raw.environment === undefined || raw.environment === "development") &&
      (marker === true ||
        (typeof marker === "string" && marker.toLowerCase() === "true")),
  );
  const comparisonId = tags.get("df.comparison");
  const proposalHash = tags.get("df.proposal");
  const variant = tags.get("variant");
  if (tags.has("df.comparison") || tags.has("df.proposal")) {
    insist(
      typeof comparisonId === "string" &&
        comparison.test(comparisonId) &&
        typeof proposalHash === "string" &&
        /^[a-f0-9]{64}$/.test(proposalHash) &&
        (variant === "broken" || variant === "quiet" || variant === "fixed"),
    );
  }

  // Construct URLs from validated identifiers. Never emit response body text,
  // arbitrary tags, stack frames, raw exception messages, users or HTTP data.
  return {
    sentry: {
      projectId: config.projectId,
      issueId: raw.groupID,
      issueUrl:
        "https://" +
        config.organization +
        ".sentry.io/issues/" +
        raw.groupID +
        "/",
      eventId,
      traceId,
      observedAt: new Date(raw.dateCreated).toISOString(),
      environment: "development" as const,
      synthetic: true,
      ...(typeof comparisonId === "string" &&
      typeof proposalHash === "string" &&
      (variant === "broken" || variant === "quiet" || variant === "fixed")
        ? { comparisonId, proposalHash, variant }
        : {}),
    },
    trace: { id: traceId, errors: [{ eventId, traceId }] },
  };
}
export type SentryEvidence = ReturnType<typeof projectEvent>;

async function readJson(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) throw new ReadError("Sentry returned an empty response.");
  try {
    const overLimit = "Sentry event exceeds the 2 MiB response limit.";
    if (Number(response.headers.get("content-length")) > maxBytes)
      throw new ReadError(overLimit);
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let text = "",
      size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) throw new ReadError(overLimit);
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    const value: unknown = JSON.parse(text);
    uniqueKeys(text);
    return value;
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export async function readSentryEvent(
  config: Settings,
  eventId: string,
  request: (url: string, init: RequestInit) => Promise<Response> = fetch,
): Promise<SentryEvidence> {
  validate(config);
  if (!hexId.test(eventId))
    throw new ReadError(
      "A 32-character lowercase Sentry event ID is required.",
    );
  const host = hosts[config.region as keyof typeof hosts];
  const url =
    "https://" +
    host +
    "/api/0/projects/" +
    config.organization +
    "/" +
    config.projectId +
    "/events/" +
    eventId +
    "/?environment=development&collapse=adjacentEvents";
  try {
    const response = await request(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
        Authorization: "Bearer " + config.token,
      },
      redirect: "error",
      credentials: "omit",
      // Convex restricts action duration, while Node also supports a per-read deadline.
      ...(typeof AbortSignal !== "undefined" &&
      typeof AbortSignal.timeout === "function"
        ? { signal: AbortSignal.timeout(10000) }
        : {}),
    });
    if (response.status !== 200 || response.redirected) {
      await response.body?.cancel().catch(() => {});
      switch (response.status) {
        case 401:
        case 403:
          throw new ReadError(
            "Sentry denied the read. Check project:read permission.",
          );
        case 404:
          throw new ReadError(
            "Event unavailable in this development project. Check indexing, region and ID.",
          );
        case 429:
          throw new ReadError(
            "Sentry rate limit reached. Wait before another lookup.",
          );
        default:
          throw new ReadError("Sentry did not return the requested event.");
      }
    }
    return projectEvent(await readJson(response), config, eventId);
  } catch (error) {
    if (error instanceof ReadError) throw error;
    throw new ReadError(
      "Sentry read failed or returned invalid JSON. No event was imported.",
    );
  }
}

// Resolve the member on the server. Never accept a role or project supplied
// by a client. The deployment is bound to exactly one Sentry development team.
type Access = { id: string; role: string };
type Environment = Record<string, string | undefined>;
function teamSettings(team: Access, env: Environment) {
  if (
    !team.id ||
    team.id !== env.DF_SENTRY_TEAM_ID ||
    (team.role !== "editor" && team.role !== "owner")
  )
    return null;
  try {
    const config = sentryConfig(env);
    return config.projectId === "1" ? null : config;
  } catch {
    return null;
  }
}

export function sentryEnabled(team: Access, env: Environment) {
  return teamSettings(team, env) !== null;
}

export async function readTeamSentryEvent(
  membership: () => Promise<Access>,
  env: Environment,
  eventId: string,
  request?: Parameters<typeof readSentryEvent>[2],
) {
  const config = teamSettings(await membership(), env);
  const unavailable = "Sentry is unavailable for this team or role.";
  if (!config) throw new ReadError(unavailable);
  const evidence = await readSentryEvent(config, eventId, request);
  // Access may have been removed while waiting for Sentry.
  if (!sentryEnabled(await membership(), env)) throw new ReadError(unavailable);
  return evidence;
}
