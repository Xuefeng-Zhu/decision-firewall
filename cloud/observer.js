// Official OpenCode v2 session hooks. Never inspect or log request headers.
import { writeFileSync, readFileSync, existsSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";

export default {
  id: "decision-firewall-measurement",
  async setup(ctx) {
    const file = (name) => join(process.env.HOME, name);
    const plan = JSON.parse(readFileSync(file("trial.json"), "utf8"));
    const save = (name, data) =>
      writeFileSync(file(name), data, { flag: "wx" });
    const deny = (e, why) => {
      e.response = new Response(JSON.stringify({ error: { message: why } }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
      if (!existsSync(file("blocked.txt"))) save("blocked.txt", why);
    };
    await ctx.session.hook("title", (e) => {
      e.result = "Synthetic comparison";
    });
    await ctx.session.hook("retry", (e) => {
      e.decision = { retry: false };
    });
    await ctx.session.hook("context", (e) => {
      // Omit automatically supplied model/date/workstation information from the benchmark.
      e.system = e.system.filter(
        (part) =>
          !part.text?.startsWith("Today's date:") &&
          !part.text?.startsWith("# Your Model"),
      );
      e.options.maxTokens = plan.request.max_completion_tokens;
    });
    await ctx.session.hook("http.request", async (e) => {
      if (
        e.kind !== "primary" ||
        e.request.url !== plan.url ||
        e.request.method !== "POST" ||
        existsSync(file("request.json"))
      )
        return deny(e, "Unexpected request or retry");
      try {
        const bytes = Buffer.from(await e.request.clone().arrayBuffer());
        const body = bytes[0] === 31 ? gunzipSync(bytes) : bytes;
        if (!isDeepStrictEqual(JSON.parse(body), plan.request))
          return deny(e, "Request differs from synthetic plan");
        if (Date.now() - Date.parse(plan.checkedAt) > 45000)
          return deny(e, "Refresh zero-price check");
        save("request.json", body);
        save("sent.txt", new Date().toISOString());
      } catch {
        return deny(e, "Unable to validate planned request");
      }
    });
    await ctx.session.hook("http.response", async (e) => {
      if (
        e.kind !== "primary" ||
        !existsSync(file("request.json")) ||
        existsSync(file("status.txt"))
      )
        return;
      save("status.txt", String(e.response.status));
      const raw = Buffer.from(await e.response.clone().arrayBuffer());
      save("response.sse", raw);
      save("received.txt", new Date().toISOString());
    });
  },
};
