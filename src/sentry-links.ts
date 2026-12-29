// Never follow a URL supplied by an evidence file. Only construct links to
// Sentry from a bounded slug, project number and hexadecimal SDK identifiers.
export function sentryLinks(evidence: Record<string, unknown>) {
  const { sentry, trace } = evidence;
  if (
    !sentry ||
    typeof sentry !== "object" ||
    !trace ||
    typeof trace !== "object"
  )
    return;
  const { org, projectId } = sentry as Record<string, unknown>;
  const { id, errors } = trace as Record<string, unknown>;
  const validId = (x: unknown): x is string =>
    typeof x === "string" && /^(?!0{32}$)[a-f0-9]{32}$/.test(x);
  if (
    typeof org !== "string" ||
    !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(org) ||
    typeof projectId !== "string" ||
    !/^[1-9][0-9]{1,19}$/.test(projectId) ||
    !validId(id)
  )
    return;
  const base = "https://" + org + ".sentry.io/";
  const error = Array.isArray(errors) ? errors[0] : undefined;
  return {
    trace: base + "explore/traces/trace/" + id + "/?project=" + projectId,
    event:
      validId(error?.eventId) && error.traceId === id
        ? base + "issues/?project=" + projectId + "&query=" + error.eventId
        : null,
  };
}
