// Only the disposable --sentry-connect launcher imports the approved film contract.
// The public ingestion DSN travels in a loopback request, never argv, logs or files.
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import { join } from "node:path";
import { referenceRun } from "../hosted/reference.ts";
import { uniqueKeys } from "../shared/assessment.ts";
import type { Contract, History, Store } from "../shared/model.ts";
import { assertHistory } from "../shared/verify.ts";
import { convexStore } from "../server/convex.ts";
import { decisionFor } from "../server/history.ts";
import { listProposals } from "../server/proposals.ts";
import { deliveryApproval, replay, receipt } from "../server/replay.ts";
import {
  developmentDsn,
  initializeDevelopmentDelivery,
} from "../server/telemetry.ts";

const local = "127.0.0.1";
const id = /^[1-9][0-9]{0,19}$/;
const command = (project: string) => [
  "--send-synthetic",
  "--project=" + project,
];

export async function verifiedContract() {
  const text = readFileSync("docs/v4/film/evidence.json", "utf8");
  uniqueKeys(text);
  const history: History = JSON.parse(text);
  await assertHistory(history);
  assert.equal(history.runs.length, 1);
  assert.equal(history.contracts.length, 1);
  const [run] = history.runs,
    [contract] = history.contracts;
  assert.equal(run.hash, referenceRun);
  const proposals = listProposals();
  assert.deepEqual(await decisionFor(proposals[0]), contract.decision);
  assert.deepEqual(
    proposals,
    run.results.map((r) => r.observation.proposal),
  );
  return contract;
}

function html(contract: Contract, project: string, nonce: string) {
  const escape = (text: string) =>
    text
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Decision Firewall · Sentry connection</title>
 <style nonce="${nonce}">
 *{box-sizing:border-box}body{background:#f5f6fb;color:#212438;font:15px/1.5 system-ui;margin:0}
 main{margin:28px auto;max-width:720px;background:#fff;border:1px solid #d8dced;border-radius:16px;padding:clamp(16px,4vw,36px)}
 h1{letter-spacing:-.045em;line-height:1.15;font-size:29px;margin:6px 0 14px} p{margin:8px 0}small{color:#555c74}
 section{margin:16px 0;padding:15px;background:#f4f3ff;border-radius:9px;overflow-wrap:anywhere}
 code{font-size:12px}strong{font-weight:640}label{display:block;font-weight:560;margin-top:12px}
 input:not([type=checkbox]){display:block;padding:10px;width:100%;margin-top:4px;border:1px solid #b9bed4;border-radius:7px;font:inherit}
 input[type=checkbox]{width:17px;height:17px;vertical-align:middle;accent-color:#5144dc;margin:0 7px 0 0}
 button{background:#5144dc;color:white;cursor:pointer;border:0;border-radius:8px;font:600 15px system-ui;padding:12px 20px;margin-top:20px}
 pre{white-space:pre-wrap;overflow-wrap:anywhere}output{display:block;margin-top:16px;font-weight:600}
 </style></head><body><main><small>DECISION FIREWALL · LOCAL USE ONLY</small><h1>Send one synthetic Sentry replay</h1>
 <p>Developer project <strong>${project}</strong>. One error, three transactions and seven child spans. No source code, reviewer details or customer data are sent.</p>
 <section><strong>${escape(contract.decision.title)}</strong><p>${escape(contract.decision.rationale)}</p>
 <small>Entire checkpoint ${escape(contract.decision.checkpoint)} · ${escape(contract.reviewer)} · unsigned approval hash</small><br><code>${contract.hash}</code></section>
 <form autocomplete="off">
 <label>Numeric organization ID<input id="org" inputmode="numeric" required maxlength="20" pattern="[1-9][0-9]{0,19}" autocomplete="off"></label>
 <label>Public ingestion DSN<input id="dsn" type="password" required maxlength="255" autocomplete="off" spellcheck="false" data-1p-ignore data-lpignore="true"></label>
 <small>Paste the project’s public DSN. Never enter an API token. The DSN is checked in memory and excluded from receipts.</small>
 <label><input type="checkbox" id="approved" required>I reviewed the contract above and approve this single replay.</label>
 <label><input type="checkbox" id="target" required>I verified this organization and dedicated development project ${project}.</label>
 <label><input type="checkbox" id="quota" required>I verified the free Developer plan, no billable overages, and room for one error and at least ten spans.</label>
 <button type="submit">Send once to Sentry</button></form>
 <output role="status" id="status"></output><pre id="report"></pre></main>
 <script nonce="${nonce}">
 const el=id=>document.getElementById(id), form=document.querySelector("form");
 form.addEventListener("submit",async(e)=>{
  e.preventDefault();
  if(form.hidden)return;
  const body=JSON.stringify({nonce:"${nonce}",project:"${project}",contract:"${contract.hash}",org:el("org").value.trim(),dsn:el("dsn").value.trim(),approved:el("approved").checked,target:el("target").checked,quota:el("quota").checked});
  el("dsn").value="";form.hidden=true;el("status").textContent="Checking the target and replaying once…";
  try{
   const response=await fetch("/send",{method:"POST",headers:{"Content-Type":"application/json"},credentials:"omit",redirect:"error",body});
   const result=await response.json();
   el("status").textContent=result.message;
   if(result.receipt)el("report").textContent=JSON.stringify(result.receipt,null,2);
   if(response.status===400)form.hidden=false;
  }catch{el("status").textContent="Connection closed. Check the local receipt and Sentry before any further action."}
 });
 </script></body></html>`;
}

async function readForm(
  req: IncomingMessage,
  nonce: string,
  project: string,
  contract: Contract,
) {
  const length = Number(req.headers["content-length"]);
  assert(Number.isInteger(length) && length > 0 && length <= 1024);
  const chunks: Buffer[] = [];
  for await (const part of req) {
    chunks.push(part);
    assert(Buffer.concat(chunks).length <= 1024);
  }
  const text = Buffer.concat(chunks).toString("utf8");
  uniqueKeys(text);
  const body = JSON.parse(text);
  assert(
    body.nonce === nonce &&
      body.contract === contract.hash &&
      body.project === project,
  );
  assert(body.approved === true && body.target === true && body.quota === true);
  assert(
    typeof body.org === "string" &&
      id.test(body.org) &&
      typeof body.dsn === "string",
  );
  const dsn = developmentDsn(command(project), body.dsn);
  assert(new URL(dsn).hostname.startsWith("o" + body.org + ".ingest."));
  return dsn;
}

export async function serveConnector(
  project: string,
  contract: Contract,
  send: (dsn: string) => Promise<ReturnType<typeof receipt>>,
) {
  assert(id.test(project) && project !== "1");
  const nonce = randomBytes(24).toString("hex");
  let claimed = false;
  const server = createServer(async (req, res) => {
    const host = local + ":" + req.socket.localPort;
    const origin = "http://" + host;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "same-origin");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; script-src 'nonce-" +
        nonce +
        "'; style-src 'nonce-" +
        nonce +
        "'; connect-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'",
    );
    const json = (
      status: number,
      message: string,
      result?: ReturnType<typeof receipt>,
    ) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ message, receipt: result }));
    };
    if (
      req.headers.host !== host ||
      req.socket.remoteAddress !== local ||
      (req.headers.origin && req.headers.origin !== origin)
    )
      return json(403, "Loopback requests only.");
    if (claimed) return json(409, "This replay has already been claimed.");
    if (req.method === "GET" && req.url === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(html(contract, project, nonce));
    }
    if (
      req.method !== "POST" ||
      req.url !== "/send" ||
      req.headers.origin !== origin ||
      req.headers["content-type"] !== "application/json"
    )
      return json(403, "Use the local confirmation form.");
    const dsn = await readForm(req, nonce, project, contract).catch(() => null);
    if (!dsn)
      return json(
        400,
        "No send. Check the matching numeric organization, project, public DSN and confirmations.",
      );
    if (claimed) return json(409, "This replay has already been claimed.");
    claimed = true;
    try {
      const result = await send(dsn);
      json(
        200,
        "Four successful intake responses. Convex verified the replay. Check Sentry indexing separately.",
        result,
      );
    } catch {
      json(
        502,
        "Delivery stopped. Partial intake is possible. Inspect the project and local files before any further action.",
      );
    } finally {
      server.close();
    }
  });
  server.requestTimeout = 15000;
  server.listen(0, local);
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address === "object");
  return { server, origin: "http://" + local + ":" + address.port };
}

export async function runApproved(
  db: Store,
  contract: Contract,
  project: string,
  dsn: string,
) {
  assert.deepEqual(await db.history(), { contracts: [], runs: [] });
  await db.approve(contract);
  const approved = await deliveryApproval(await db.history(), contract.hash);
  assert.deepEqual(approved, contract);
  initializeDevelopmentDelivery(command(project), dsn);
  const run = await replay(db, approved);
  const history = await db.history();
  await assertHistory(history);
  assert.deepEqual(history, { contracts: [contract], runs: [run] });
  assert.deepEqual(
    run.results.map(
      ({ observation: o }) => o.trace.correlation?.intake?.length,
    ),
    [2, 1, 1],
  );
  return { history, report: receipt(run) };
}

async function main() {
  const target = process.argv[2]?.match(/^--project=([1-9][0-9]{1,19})$/);
  const url = process.env.DF_CONVEX_TEST_URL,
    name = process.env.DF_CONVEX_TEST_NAME;
  assert(
    process.argv.length === 3 &&
      target &&
      url &&
      name &&
      /^decision-firewall-[0-9a-f]{12}$/.test(name),
  );
  const db = convexStore(url);
  const instance = await fetch(url + "/instance_name", {
    redirect: "error",
    signal: AbortSignal.timeout(2000),
  });
  assert(instance.ok && (await instance.text()) === name);
  const contract = await verifiedContract();
  assert.deepEqual(await db.history(), { contracts: [], runs: [] });
  const project = target[1],
    dir = ".local/teams";
  const marker = join(dir, "hosted-sentry.attempt");
  const output = join(dir, "hosted-sentry.json");
  const summary = join(dir, "hosted-sentry-receipt.json");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if ([marker, output, summary].some((path) => existsSync(path))) {
    console.error(
      "A prior attempt or receipt already exists. No send. Inspect Sentry and .local/teams.",
    );
    process.exitCode = 1;
    return;
  }
  const save = (file: string, value: unknown) =>
    writeFileSync(file, JSON.stringify(value, null, 2), {
      flag: "wx",
      mode: 0o600,
    });
  let passed = false;
  const { server, origin } = await serveConnector(
    project,
    contract,
    async (dsn) => {
      // This cross-process marker persists even after a partial or interrupted send.
      save(marker, {
        project,
        contract: contract.hash,
        attemptedAt: new Date().toISOString(),
      });
      const { history, report } = await runApproved(db, contract, project, dsn);
      save(output, history);
      save(summary, { project, ...report });
      passed = true;
      return report;
    },
  );
  console.log("One-time confirmation form · " + origin + "/");
  const expiry = setTimeout(
    () => {
      if (!server.listening) return;
      server.close();
    },
    15 * 60 * 1000,
  );
  await once(server, "close");
  clearTimeout(expiry);
  if (!passed) {
    console.error(
      "No verified receipt. Check .local/teams and Sentry for partial delivery.",
    );
    process.exitCode = 1;
  } else
    console.log(
      "Saved verified intake and replay in .local/teams. Confirm indexing in Sentry.",
    );
}

if (import.meta.main)
  main().catch(() => {
    console.error(
      "Could not start. Use node scripts/convex.mjs --sentry-connect --project=<id> with a fresh temporary ledger.",
    );
    process.exitCode = 1;
  });
