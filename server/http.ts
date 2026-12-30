import { createServer, type IncomingMessage } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { createReadStream, existsSync } from "node:fs";
import { extname } from "node:path";
import type { Decision, Store, Workspace } from "../shared/model.ts";
import { assertHistory, makeContract } from "../shared/verify.ts";
import { sampleDecision, importDecision } from "./entire.ts";
import { listProposals } from "./proposals.ts";
import { decisionFor, readCommentary } from "./history.ts";
import { study } from "./study.ts";
import { replay } from "./replay.ts";
import type { ReviewHub } from "./pr.ts";
import { observe } from "./service.ts";

class RequestError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

async function parse(request: IncomingMessage, fields: string[]) {
  if (request.headers["content-type"]?.split(";")[0] !== "application/json")
    throw new RequestError("Expected application/json.", 415);
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of request) {
    total += chunk.length;
    if (total > 70000) throw new RequestError("Checkpoint is too large.", 413);
    chunks.push(chunk);
  }
  try {
    const obj = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (
      !obj ||
      typeof obj !== "object" ||
      Array.isArray(obj) ||
      Object.keys(obj).some((key) => !fields.includes(key))
    )
      throw new Error();
    return obj as Record<string, unknown>;
  } catch {
    throw new RequestError("Invalid request fields.");
  }
}

function project(input: unknown) {
  try {
    return importDecision(input);
  } catch (e) {
    throw new RequestError(
      e instanceof Error ? e.message : "Invalid checkpoint.",
    );
  }
}

const mime: Record<string, string> = {
  ".png": "image/png",
  ".srt": "application/x-subrip; charset=utf-8",
  ".vtt": "text/vtt; charset=utf-8",
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
};

export function createApp(
  store: Store,
  engine: Workspace["engine"],
  hub?: ReviewHub,
) {
  let incident: ReturnType<typeof observe> | undefined;
  let historyLink: Promise<Decision> | undefined;
  function linked() {
    return (historyLink ??= decisionFor(listProposals()[0]).catch((e) => {
      historyLink = undefined;
      throw e;
    }));
  }
  async function state(): Promise<Workspace> {
    const data = await store.history();
    await assertHistory(data);
    const head = data.contracts.at(-1);
    const latest = data.runs.findLast((r) => r.contractHash === head?.hash);
    const broken =
      latest?.results[0].observation ??
      (await (incident ??= observe("broken").catch((e) => {
        incident = undefined;
        throw e;
      })));
    const source = await linked();
    return {
      ...data,
      engine,
      sample: sampleDecision,
      incident: broken,
      proposals: listProposals(),
      linked: source,
      commentary: readCommentary(source),
    };
  }

  return createServer(async (req, res) => {
    const send = (data: unknown, status = 200) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(data));
    };
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    );
    const path = req.url?.split("?")[0] ?? "/";
    try {
      const host = req.headers.host;
      const allowed = ["127.0.0.1", "localhost"].map(
        (name) => name + ":" + req.socket.localPort,
      );
      if (
        !host ||
        !allowed.includes(host) ||
        (req.headers.origin && req.headers.origin !== "http://" + host)
      )
        throw new RequestError("Local workspace only.", 403);
      if (path === "/api/firewall" && hub) {
        if (req.method === "GET") return send(hub.state());
        if (req.method !== "POST") throw new RequestError("Use POST.", 405);
        if (
          req.headers.origin !== "http://" + host ||
          (req.headers["sec-fetch-site"] &&
            req.headers["sec-fetch-site"] !== "same-origin")
        )
          throw new RequestError("Open the local workspace.", 403);
        const body = await parse(req, [
          "action",
          "repo",
          "branch",
          "scope",
          "sha",
          "version",
          "id",
          "approval",
        ]);
        try {
          return send(await hub.dispatch(body));
        } catch (e) {
          return send(
            {
              error:
                e instanceof Error
                  ? e.message
                  : "Could not update the repository.",
            },
            400,
          );
        }
      }
      if (req.method === "GET") {
        if (path === "/api/repairs")
          return send((await import("./repair.ts")).repairCases());
        if (path === "/api/flash")
          return send((await import("./flash.ts")).flash());
        if (path === "/api/study") return send(study());
        if (path === "/api/workspace") return send(await state());
        if (path === "/demo.mp4") {
          const built = new URL("../dist/demo.mp4", import.meta.url);
          const movie = existsSync(built)
            ? built
            : new URL("../docs/v4/film/decision-firewall.mp4", import.meta.url);
          const { size } = await stat(movie);
          const range = req.headers.range;
          const part = range?.match(/^bytes=(\d+)-(\d*)$/);
          const start = part ? Number(part[1]) : 0;
          const end = Math.min(
            part?.[2] ? Number(part[2]) : size - 1,
            size - 1,
          );
          if (range && (!part || start > end)) {
            res.writeHead(416, { "Content-Range": "bytes */" + size }).end();
            return;
          }
          res.writeHead(part ? 206 : 200, {
            "Content-Type": "video/mp4",
            "Accept-Ranges": "bytes",
            "Content-Length": end - start + 1,
            ...(part
              ? { "Content-Range": "bytes " + start + "-" + end + "/" + size }
              : {}),
          });
          const stream = createReadStream(movie, { start, end });
          res.once("close", () => stream.destroy());
          stream.on("error", () => res.destroy()).pipe(res);
          return;
        }
        const file = path === "/" ? "/index.html" : path;
        if (
          file !== "/index.html" &&
          file !== "/mark.svg" &&
          file !== "/preview.png" &&
          file !== "/demo-cover.png" &&
          file !== "/demo.vtt" &&
          file !== "/demo.srt" &&
          !/^\/assets\/[\w.-]+$/.test(file)
        )
          throw new RequestError("Page not found.", 404);
        const bytes = await readFile(
          new URL("../dist" + file, import.meta.url),
        ).catch(() => {
          throw new RequestError("Build the app with npm run build.", 404);
        });
        res.writeHead(200, {
          "Content-Type": mime[extname(file)] || "application/octet-stream",
        });
        return res.end(bytes);
      }
      if (req.method !== "POST")
        throw new RequestError("Unsupported method.", 405);
      if (path === "/api/flash") {
        await parse(req, []);
        const { flash, recheckFlash } = await import("./flash.ts");
        await recheckFlash();
        return send(flash());
      }
      if (path === "/api/repair") {
        const { task, picks } = await parse(req, ["task", "picks"]);
        const result = await (
          await import("./repair.ts")
        ).runRepair(task, picks);
        if (!result)
          throw new RequestError("Select one listed edit for each module.");
        return send(result);
      }
      if (path === "/api/import") {
        const { checkpoint } = await parse(req, ["checkpoint"]);
        return send(project(checkpoint));
      }
      if (path !== "/api/approve" && path !== "/api/replay")
        throw new RequestError("Unknown action.", 404);
      const approve = path === "/api/approve";
      const body = await parse(
        req,
        approve
          ? [
              "head",
              "reviewer",
              "note",
              "checkpoint",
              "confirmed",
              "useSample",
              "verifiedCommit",
            ]
          : ["head"],
      );
      const history = await store.history();
      await assertHistory(history);
      const previous = history.contracts.at(-1) ?? null;
      if (body.head !== (previous?.hash ?? null))
        throw new RequestError("Stale contract.", 409);
      if (approve) {
        if (
          body.confirmed !== true ||
          typeof body.reviewer !== "string" ||
          typeof body.note !== "string" ||
          body.reviewer.trim().length < 2 ||
          body.reviewer.length > 40 ||
          body.note.length > 240
        )
          throw new RequestError(
            "Confirm the contract with a reviewer alias of 2–40 characters.",
          );
        if (
          body.verifiedCommit !== undefined &&
          (body.checkpoint !== undefined ||
            body.useSample ||
            body.verifiedCommit !== (await linked()).proof?.commit)
        )
          throw new RequestError(
            "Review the verified checkpoint before approval.",
          );
        const decision: Decision =
          body.verifiedCommit !== undefined
            ? await linked()
            : body.checkpoint !== undefined
              ? project(body.checkpoint)
              : body.useSample === true || !previous
                ? sampleDecision
                : previous.decision;
        if (decision.proof) await decisionFor(listProposals()[0]);
        if (Date.parse(decision.recordedAt) > Date.now())
          throw new RequestError(
            "The decision cannot be dated after approval.",
          );
        await store.approve(
          await makeContract(decision, body.reviewer, body.note, previous),
        );
      } else {
        if (!previous)
          throw new RequestError("Approve a contract before replaying.", 409);
        await replay(store, previous);
      }
      return send(await state(), 201);
    } catch (error) {
      if (error instanceof RequestError && error.status !== 409)
        return send({ error: error.message }, error.status);
      if (
        error instanceof RequestError ||
        (error instanceof Error && /stale/i.test(error.message))
      )
        return send(
          {
            error:
              "Approval required or version changed. Refresh and review the latest version.",
          },
          409,
        );
      console.error(
        "Workspace action failed",
        error instanceof Error ? error.message.slice(0, 180) : "Unknown error",
      );
      send(
        {
          error:
            "Could not verify the workspace. Check the local store and server log, then refresh.",
        },
        503,
      );
    }
  });
}
