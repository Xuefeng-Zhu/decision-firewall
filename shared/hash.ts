function canonical(value: unknown): string {
  if (value === null || typeof value === "boolean" || typeof value === "string")
    return JSON.stringify(value);
  if (typeof value === "number" && Number.isFinite(value))
    return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (typeof value === "object" && value) {
    const object = value as Record<string, unknown>;
    return (
      "{" +
      Object.keys(object)
        .sort()
        .map((key) => JSON.stringify(key) + ":" + canonical(object[key]))
        .join(",") +
      "}"
    );
  }
  throw new TypeError("Only finite JSON data can be bound to evidence.");
}

export async function digest(value: unknown): Promise<string> {
  const encoded = new TextEncoder().encode(canonical(value));
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", encoded));
  return Array.from(hash, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function intact({ hash, ...data }: { hash: string }) {
  return hash === (await digest(data));
}
