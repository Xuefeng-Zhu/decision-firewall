import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { AxeBuilder } from "@axe-core/playwright";
import { chromium, type Page } from "playwright";
import type { History } from "../shared/model.ts";
import { assertHistory } from "../shared/verify.ts";

const base = new URL(process.argv[2]);
assert(/^https?:$/.test(base.protocol) && base.href.endsWith("/"));
const folder = "test-results/pages";
await mkdir(folder, { recursive: true });
const film: History = JSON.parse(
  await readFile("docs/v4/film/evidence.json", "utf8"),
);
const traces = new Set(
  film.runs.flatMap((run) => run.results.map((r) => r.observation.trace.id)),
);
const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const browser = await chromium.launch({
  executablePath:
    process.env.DF_CHROMIUM || (existsSync(chrome) ? chrome : undefined),
});
const issues: string[] = [];
let scans = 0;
let requests = 0;

async function capture(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  assert(
    await page.evaluate(() =>
      [
        document.documentElement,
        ...document.querySelectorAll("dialog, .guided, .guided-controls"),
      ].every((el) => el.scrollWidth <= el.clientWidth + 1),
    ),
    "Horizontal overflow at " + name,
  );
  await page.screenshot({ path: join(folder, name + ".png"), fullPage: true });
  const result = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  for (const rule of result.violations)
    for (const node of rule.nodes)
      issues.push(
        name + " " + rule.id + " " + node.target + " " + node.failureSummary,
      );
  scans++;
  console.log("Checked", name);
}

async function exportRun(page: Page, name: string, label = "Export evidence") {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: label, exact: true }).click();
  const path = join(folder, name + ".json");
  await (await pending).saveAs(path);
  const history: History = JSON.parse(await readFile(path, "utf8"));
  await assertHistory(history);
  assert.equal(history.contracts.length, 1);
  assert.equal(history.runs.length, 1);
  return history;
}

// Short synchronous steps must stay ordered even when the browser clock is coarse.
function checkRetry(history: History) {
  const results = history.runs[0].results;
  assert.deepEqual(
    results.map((r) => r.verdict),
    ["failed", "failed", "verified"],
  );
  for (const {
    observation: { trace },
  } of results) {
    let end = 0;
    for (const span of trace.spans) {
      assert(
        span.startMs >= end,
        "Overlapping steps: " + JSON.stringify(trace.spans),
      );
      end = span.startMs + span.durationMs;
    }
    assert(end <= trace.durationMs);
  }
}

async function review(alias: string, mobile: boolean) {
  const ctx = await browser.newContext({
    viewport: mobile
      ? { width: 320, height: 810 }
      : { width: 1440, height: 960 },
    serviceWorkers: "block",
    reducedMotion: "reduce",
    locale: "en-US",
  });
  await ctx.route("**/*", (route) => {
    const req = route.request();
    if (req.method() === "GET" && req.url().startsWith(base.href)) {
      requests++;
      return route.continue();
    }
    issues.push(
      "Blocked unexpected request " +
        req.method() +
        " " +
        new URL(req.url()).pathname,
    );
    return route.abort();
  });
  await ctx.routeWebSocket("**/*", (ws) => {
    issues.push("Unexpected WebSocket");
    return ws.close();
  });
  ctx.on("response", (r) => {
    if (r.status() >= 400 || !r.url().startsWith(base.href))
      issues.push(
        "Unexpected response " + r.status() + " " + new URL(r.url()).pathname,
      );
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on("pageerror", (error) => issues.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") issues.push(msg.text());
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const dialog = page.getByRole("dialog", { name: "Guided review" });
  const next = (name: string) =>
    dialog.getByRole("button", { name, exact: true }).click();
  await page.goto(base.href + "#incident");
  await page
    .getByText("Example workspace", { exact: true })
    .first()
    .waitFor({
      state: mobile ? "attached" : "visible",
    });
  await button("Review contract").click();
  await button("Approve v1").waitFor();
  assert.equal(await page.locator('input[type="file"]').count(), 0);
  assert.equal(await button("Import Entire JSON").count(), 0);
  await page.keyboard.press("Escape");
  await button("Guided review").click();
  assert.match(await dialog.innerText(), /HTTP 500.*DuplicateOrderError/);
  await next("Review Entire decision");
  const approve = button("Approve v1");
  assert(await approve.isDisabled());
  await dialog.getByLabel("Reviewer alias").fill(alias);
  assert(await approve.isDisabled());
  await dialog.getByRole("checkbox").check();
  if (!mobile) await capture(page, "approval");
  await approve.click();
  await next("Replay both patches");
  await dialog.getByText("SHP-002", { exact: false }).first().waitFor();
  const quiet = await dialog.innerText();
  for (const text of [
    "Failed",
    "HTTP 200",
    "0 errors",
    "1 of 3",
    "RCPT-1042-2",
    "shipment.create",
  ])
    assert(quiet.includes(text), text);
  await capture(page, mobile ? "quiet-mobile" : "quiet");
  await next("Inspect correct fix");
  await dialog
    .getByText(/receipt\.reuse/)
    .first()
    .waitFor();
  const fixed = await dialog.innerText();
  for (const text of ["Verified", "HTTP 200", "0 errors", "3 of 3", "SHP-001"])
    assert(fixed.includes(text), text);
  assert.doesNotMatch(fixed, /SHP-002|RCPT-1042-2/);
  await capture(page, mobile ? "fixed-mobile" : "fixed");
  await next("Inspect replay");
  const published = page.getByRole("region", { name: "Published evidence" });
  assert.match(
    await published.innerText(),
    /matches the recorded checks and verdicts/,
  );
  if (!mobile)
    assert.deepEqual(await exportRun(page, "reference", "Reference"), film);
  await capture(page, mobile ? "replay-mobile" : "replay");
  const history = await exportRun(page, mobile ? "mobile" : "desktop");
  const [contract] = history.contracts;
  assert.equal(contract.reviewer, alias);
  assert.equal(contract.version, 1);
  assert.deepEqual(contract.decision, film.contracts[0].decision);
  const [run] = history.runs;
  checkRetry(history);
  for (const { observation } of run.results) {
    assert(!traces.has(observation.trace.id), "Trace was reused");
    traces.add(observation.trace.id);
    assert.equal(observation.trace.correlation?.comparisonId, run.id);
    assert.equal(observation.trace.correlation?.intake, undefined);
  }
  return { page, button, history };
}

try {
  const desktop = await review("Desktop reviewer", false);
  const mobile = await review("Mobile reviewer", true);
  for (const { page, history } of [desktop, mobile]) {
    await page.reload();
    await page
      .getByText("1 of 3 checks passed", { exact: true })
      .first()
      .waitFor();
    assert.deepEqual(
      await exportRun(page, "reload-" + page.viewportSize()?.width),
      history,
    );
    await page.getByRole("button", { name: "Open in Reviews" }).click();
    assert.equal(
      await page.getByLabel("Reviewer", { exact: true }).inputValue(),
      "",
    );
    assert.equal(
      await page
        .getByLabel("Decision source (optional)", { exact: true })
        .inputValue(),
      history.contracts[0].decision.checkpoint,
    );
    await page
      .getByLabel("Reviewer", { exact: true })
      .fill("Synthetic replay reviewer");
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Approve contract" }).click();
    for (const [index, result] of history.runs[0].results.entries()) {
      const editor = page.getByRole("textbox", {
        name: "Evidence " + (index + 1),
        exact: true,
      });
      assert.deepEqual(
        JSON.parse(await editor.inputValue()),
        result.observation,
      );
    }
    await page.getByRole("button", { name: "Run checks", exact: true }).click();
    await page.getByText("Passed", { exact: true }).waitFor();
    assert.equal(await page.getByText("Failed", { exact: true }).count(), 2);
    if (page.viewportSize()!.width <= 920)
      await page.getByRole("button", { name: "Navigation" }).click();
    await page.getByRole("link", { name: "Memory study" }).click();
    const rows = page.locator(".flash-study button.flash-row");
    await rows.first().waitFor();
    assert.equal(await rows.count(), 11);
    await rows.filter({ hasText: "Bike usage report" }).click();
  }
  const { page, button } = desktop;
  await button("Recheck 22 attempts").click();
  await button("22 attempts verified").waitFor();
  await capture(page, "study");
  await capture(mobile.page, "study-mobile");
  await button("Multi-file repair lab").click();
  await button("Bike usage report").click();
  await button("Test patch").click();
  await page.locator(".lab-results h3").filter({ hasText: "Failed" }).waitFor();
  await page.getByText("Reveal Entire decision").click();
  await button("Use reviewed edits").click();
  await button("Test patch").click();
  await page
    .getByText("Passed · 4 of 4 checks passed", { exact: true })
    .waitFor();
  assert.equal(
    (await page.locator(".lab-results pre").textContent())?.match(
      /^diff --git /gm,
    )?.length,
    2,
  );
  await capture(page, "lab");
  // A new tab in the same browser must not inherit an unrelated review.
  const manual = await page.context().newPage();
  manual.on("pageerror", (e) => issues.push(e.message));
  manual.setDefaultTimeout(15000);
  await manual.goto(base.href + "#incident");
  const pick = (name: string) =>
    manual.getByRole("button", { name, exact: true }).click();
  await pick("Review contract");
  await manual.getByLabel("Reviewer alias").fill("Manual reviewer");
  await manual
    .getByLabel("Review note")
    .fill("Preserve the original shipment.");
  await manual.getByRole("checkbox").check();
  await pick("Approve v1");
  await pick("Run replay");
  await manual
    .getByText("1 of 3 checks passed", { exact: true })
    .first()
    .waitFor();
  const direct = await exportRun(manual, "manual");
  checkRetry(direct);
  assert.equal(direct.contracts[0].reviewer, "Manual reviewer");
  for (const { observation } of direct.runs[0].results) {
    assert(!traces.has(observation.trace.id));
    traces.add(observation.trace.id);
  }
  await manual.locator(".checkpoint").click();
  await pick("New version");
  await manual.getByLabel("Reviewer alias").fill("Second reviewer");
  await manual.getByRole("checkbox").check();
  await pick("Approve v2");
  await pick("Run replay");
  await manual
    .getByText("1 of 3 checks passed", { exact: true })
    .first()
    .waitFor();
  const pending = manual.waitForEvent("download");
  await pick("Export evidence");
  const file = join(folder, "manual-v2.json");
  await (await pending).saveAs(file);
  const v2: History = JSON.parse(await readFile(file, "utf8"));
  await assertHistory(v2);
  checkRetry(v2);
  assert.equal(v2.contracts.length, 2);
  assert.equal(v2.contracts[1].previous, direct.contracts[0].hash);
  for (const { observation } of v2.runs[0].results) {
    assert(!traces.has(observation.trace.id));
    traces.add(observation.trace.id);
  }
  await capture(manual, "manual-v2");
  assert.deepEqual(issues, []);
  console.log(
    "Browser demo PASS · three isolated tabs · four runs · 12 fresh traces · 22 attempts ·",
    scans,
    "axe scans ·",
    requests,
    "GET requests",
  );
} finally {
  await browser.close();
}
