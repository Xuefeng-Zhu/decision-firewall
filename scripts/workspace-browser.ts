import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { AxeBuilder } from "@axe-core/playwright";
import { chromium, type Page } from "playwright";
import { evaluate, readCase, type CaseFile } from "../shared/cases.ts";
import type { History } from "../shared/model.ts";

// Exercise the published build in fresh contexts without an account or a server.
const base = new URL(process.argv[2]);
assert(/^https?:$/.test(base.protocol) && base.href.endsWith("/"));
const folder = "test-results/workspace";
await mkdir(folder, { recursive: true });
const [policy, quiet, fixed] = await Promise.all(
  ["policy", "quiet", "fixed"].map(async (name) =>
    JSON.parse(await readFile("fixtures/review-" + name + ".json", "utf8")),
  ),
);
const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const browser = await chromium.launch({
  executablePath:
    process.env.DF_CHROMIUM || (existsSync(chrome) ? chrome : undefined),
});
const issues: string[] = [];
let requests = 0;
let scans = 0;

async function openWorkspace(width: number) {
  const ctx = await browser.newContext({
    viewport: { width, height: width === 320 ? 810 : 960 },
    serviceWorkers: "block",
    reducedMotion: "reduce",
    locale: "en-US",
  });
  await ctx.route("**/*", (route) => {
    const request = route.request();
    if (request.method() === "GET" && request.url().startsWith(base.href)) {
      requests++;
      return route.continue();
    }
    issues.push(
      "Blocked request " +
        request.method() +
        " " +
        new URL(request.url()).pathname,
    );
    return route.abort();
  });
  await ctx.routeWebSocket("**/*", (ws) => {
    issues.push("Unexpected WebSocket");
    return ws.close();
  });
  ctx.on("response", (response) => {
    if (response.status() >= 400 || !response.url().startsWith(base.href))
      issues.push(
        "Unexpected response " +
          response.status() +
          " " +
          new URL(response.url()).pathname,
      );
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror", (error) => issues.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") issues.push(message.text());
  });
  await page.goto(base.href + "#reviews");
  await home(page).waitFor();
  return page;
}

function home(page: Page) {
  return page.getByRole("heading", { name: "Reviews", exact: true, level: 1 });
}

function button(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true });
}

async function inspect(page: Page, step: string) {
  const name = step + "-" + page.viewportSize()!.width;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(folder, name + ".png"), fullPage: true });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
    "Horizontal overflow at " + name,
  );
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

async function download(page: Page, name: string) {
  const pending = page.waitForEvent("download");
  await button(page, "Export review").click();
  const file = join(folder, name + ".json");
  await (await pending).saveAs(file);
  return readCase(await readFile(file, "utf8"));
}

async function importJson(page: Page, text: string) {
  const [picker] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("button", { name: /^(Browse files|Import file)$/ }).click(),
  ]);
  assert.equal(
    await picker.element().getAttribute("aria-label"),
    "Import JSON",
  );
  await picker.setFiles({
    name: "review.json",
    mimeType: "application/json",
    buffer: Buffer.from(text),
  });
}

async function verdicts(page: Page) {
  await page.getByRole("heading", { name: "Check results" }).waitFor();
  for (const name of ["Failed", "Passed"])
    await page.getByText(name, { exact: true }).first().waitFor();
}

async function approveContract(page: Page, capture = false) {
  const reviewer = page.getByLabel("Reviewer", { exact: true });
  const approve = button(page, "Approve contract");
  assert.equal(await reviewer.inputValue(), "", "Require a new reviewer");
  await reviewer.fill("Test reviewer");
  assert(await approve.isDisabled(), "Approval must require confirmation");
  await page.getByRole("checkbox").check();
  if (capture) await inspect(page, "contract");
  await approve.click();
  await button(page, "Run checks").waitFor();
}

async function approveAndRun(page: Page, capture = false) {
  await approveContract(page, capture);
  if (capture) await inspect(page, "evidence");
  await button(page, "Run checks").click();
  await verdicts(page);
}

async function visitGuidedReview(page: Page) {
  await page.getByRole("link", { name: "Guided review", exact: true }).click();
  const guide = page.getByRole("dialog", { name: "Guided review" });
  await guide.waitFor();
  assert.match(await guide.innerText(), /HTTP 500.*DuplicateOrderError/);
  await page.keyboard.press("Escape");
  await guide.waitFor({ state: "hidden" });
  const menu = page.getByRole("button", { name: "Navigation" });
  if (await menu.isVisible()) await menu.click();
  await page.locator('.df-side a[href="#reviews"]').click();
  await home(page).waitFor();
}

async function review(width: number) {
  const page = await openWorkspace(width);
  try {
    await button(page, "New review").waitFor();
    await inspect(page, "reviews");
    await visitGuidedReview(page);
    await page.getByRole("button", { name: policy.name }).click();
    await approveAndRun(page, true);
    await inspect(page, "comparison");

    const file = await download(page, "comparison-" + width);
    assert.equal(file.revisions.length, 1);
    assert.equal(file.runs.length, 1);
    assert.deepEqual(file.revisions[0].policy, {
      ...policy,
      reviewer: "Test reviewer",
    });
    const candidates = file.runs[0].candidates;
    assert.deepEqual(
      candidates.map((item) => item.evidence),
      [quiet, fixed],
    );
    assert.deepEqual(
      candidates.map((item) => item.assessment.verdict),
      ["failed", "passed"],
    );
    assert.deepEqual(
      candidates[0].assessment.results.map((item) => item.status),
      ["pass", "fail", "fail", "fail"],
    );

    await page.reload();
    await verdicts(page);
    assert.deepEqual(await download(page, "reloaded-" + width), file);
    await page.goto(base.href + "#teams");
    await button(page, "Export review").waitFor();
    await inspect(page, "teams-export");
    assert.deepEqual(await download(page, "team-export-" + width), file);
    await page.getByRole("link", { name: "Inspect first" }).click();
    await verdicts(page);
    await page
      .getByRole("link", { name: "Reviews", exact: true })
      .first()
      .click();
    await home(page).waitFor();
    await inspect(page, "saved");
    const saved = page.getByRole("link", { name: policy.name });
    await saved.waitFor();
    const filter = page.getByLabel("Filter by latest outcome");
    await filter.selectOption("incomplete");
    await saved.waitFor({ state: "hidden" });
    await filter.selectOption("failed");
    await saved.waitFor();
    await importJson(page, "{ bad json");
    await page.getByRole("alert").filter({ hasText: /json/i }).waitFor();
    // A different valid history with the same ID makes an overwrite observable.
    const duplicate = await evaluate(file, [
      { label: "Conflicting run", evidence: fixed },
    ]);
    await importJson(page, JSON.stringify(duplicate));
    await page
      .getByRole("alert")
      .filter({ hasText: /already|duplicate|exists/i })
      .waitFor();
    await page.reload();
    await home(page).waitFor();
    await saved.click();
    await verdicts(page);
    assert.deepEqual(await download(page, "retained-" + width), file);
    return file;
  } finally {
    await page.context().close();
  }
}

async function restore(file: CaseFile) {
  const page = await openWorkspace(1440);
  try {
    const modified = structuredClone(file);
    modified.runs[0].candidates[0].assessment.verdict = "passed";
    await importJson(page, JSON.stringify(modified));
    await page
      .getByRole("alert")
      .filter({ hasText: /hash|comparison/i })
      .waitFor();
    await importJson(page, JSON.stringify(file));
    await verdicts(page);
    assert.deepEqual(await download(page, "restored"), file);
  } finally {
    await page.context().close();
  }
}

async function recheckOrder() {
  const text = await readFile("docs/v4/film/evidence.json", "utf8");
  const history: History = JSON.parse(text);
  const page = await openWorkspace(1440);
  try {
    await importJson(page, text);
    await approveAndRun(page);
    const file = await download(page, "rechecked-order");
    const approved = file.revisions[0].policy;
    assert.equal(approved.reviewer, "Test reviewer");
    assert.equal(approved.source, history.contracts[0].decision.checkpoint);
    const candidates = file.runs[0].candidates;
    assert.deepEqual(
      candidates.map((item) => item.evidence),
      history.runs[0].results.map((result) => result.observation),
    );
    assert.deepEqual(
      candidates.map((item) => item.assessment.verdict),
      ["failed", "failed", "passed"],
    );
  } finally {
    await page.context().close();
  }
}

async function customReview() {
  const page = await openWorkspace(1440);
  try {
    await button(page, "New review").click();
    const name = "Release stock on cancellation";
    const fields = {
      "Contract name": name,
      Service: "inventory",
      Rationale: "Cancelled orders must release all reserved stock.",
      "Field path 1": "stock.reserved",
      "Expected 1": "0",
    };
    for (const [label, value] of Object.entries(fields))
      await page.getByLabel(label, { exact: true }).fill(value);
    await page.getByRole("checkbox").check();
    await page
      .getByRole("textbox", { name: "Rationale", exact: true })
      .fill(fields.Rationale + " No exceptions.");
    assert(
      !(await page.getByRole("checkbox").isChecked()),
      "Changing the contract must reset confirmation",
    );
    await approveContract(page);
    const evidence = { stock: { available: 12 } };
    const input = page.getByRole("textbox", {
      name: "Evidence 1",
      exact: true,
    });
    await input.fill("{ incomplete");
    await button(page, "Run checks").click();
    await page.getByRole("alert").filter({ hasText: /json/i }).waitFor();
    await input.fill(JSON.stringify(evidence));
    await button(page, "Run checks").click();
    await page.getByText("Incomplete", { exact: true }).first().waitFor();
    await inspect(page, "incomplete");
    const file = await download(page, "custom");
    assert.equal(file.runs.length, 1);
    assert.equal(file.revisions[0].policy.name, name);
    assert.deepEqual(file.revisions[0].policy.rules, [
      { path: "stock.reserved", op: "eq", value: "0" },
    ]);
    const [candidate] = file.runs[0].candidates;
    assert.deepEqual(candidate.evidence, evidence);
    assert.equal(candidate.assessment.verdict, "incomplete");
    assert.equal(candidate.assessment.results[0].status, "missing");
    await button(page, "Run again").click();
    await input.fill(JSON.stringify({ stock: { reserved: 0 } }));
    await button(page, "Run checks").click();
    await page.getByText("Passed", { exact: true }).first().waitFor();
    await button(page, "New version").click();
    await page
      .getByLabel("Field path 1", { exact: true })
      .fill("stock.pending");
    await approveContract(page);
    await input.fill(JSON.stringify({ stock: { pending: 1 } }));
    await button(page, "Run checks").click();
    await page.getByText("Failed", { exact: true }).first().waitFor();
    const latest = await download(page, "custom-v2");
    assert.equal(latest.id, file.id);
    assert.equal(latest.revisions.length, 2);
    assert.deepEqual(latest.revisions[0], file.revisions[0]);
    assert.deepEqual(latest.runs[0], file.runs[0]);
    assert.deepEqual(
      latest.runs.map((run) => run.candidates[0].assessment.verdict),
      ["incomplete", "passed", "failed"],
    );
    assert.equal(latest.runs[1].revision, latest.revisions[0].hash);
    assert.equal(latest.runs[2].revision, latest.revisions[1].hash);
    await page.getByLabel("Choose run").selectOption(file.runs[0].id);
    await page.getByText("Incomplete", { exact: true }).first().waitFor();
    await page
      .getByRole("heading", { name: /Approved contract.*v1/ })
      .waitFor();
    await button(page, "Delete review").click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Delete permanently" })
      .click();
    await home(page).waitFor();
    await page.reload();
    await home(page).waitFor();
    assert.equal(await page.getByRole("link", { name }).count(), 0);
  } finally {
    await page.context().close();
  }
}

async function roundTrip() {
  const page = await openWorkspace(1440);
  try {
    await button(page, "Paste JSON").click();
    await page
      .getByRole("dialog")
      .getByRole("textbox")
      .fill(JSON.stringify(quiet));
    await button(page, "Import").click();
    await page
      .getByLabel("Contract name", { exact: true })
      .fill("Hold once on retry");
    await page.getByLabel("Service", { exact: true }).fill("credit-check");
    await page
      .getByLabel("Rationale", { exact: true })
      .fill("Each request must leave one hold including retries.");
    await page.getByLabel("Field path 1", { exact: true }).fill("holds");
    await page.getByLabel("Condition 1", { exact: true }).selectOption("count");
    await page.getByLabel("Expected 1", { exact: true }).fill("1");
    await approveContract(page);
    assert.deepEqual(
      JSON.parse(
        await page
          .getByRole("textbox", { name: "Evidence 1", exact: true })
          .inputValue(),
      ),
      quiet,
    );
    await button(page, "Run checks").click();
    await page.getByText("Failed", { exact: true }).waitFor();
    const original = await download(page, "pipeline");
    const checked = spawnSync(
      process.execPath,
      [
        "--import",
        "tsx",
        "scripts/check-review.ts",
        "--review",
        join(folder, "pipeline.json"),
        "fixtures/review-quiet.json",
        "fixtures/review-fixed.json",
      ],
      { encoding: "utf8" },
    );
    assert.equal(checked.status, 1, checked.stderr);
    const validated = await readCase(checked.stdout);
    assert.equal(validated.runs.length, 2);
    assert.deepEqual(validated.runs[0], original.runs[0]);
    const upload = async () => {
      await button(page, "Import run").click();
      await page.getByLabel("Checked review file").setInputFiles({
        name: "checked.json",
        mimeType: "application/json",
        buffer: Buffer.from(checked.stdout),
      });
    };
    await upload();
    await page
      .getByRole("dialog")
      .getByText("Passed", { exact: true })
      .waitFor();
    await inspect(page, "import-run");
    await button(page, "Append run").click();
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    await verdicts(page);
    assert.deepEqual(await download(page, "pipeline-merged"), validated);
    await upload();
    await page
      .getByRole("alert")
      .filter({ hasText: /exactly one new run/ })
      .waitFor();
    assert(await button(page, "Append run").isDisabled());
    await page.keyboard.press("Escape");
    await page.getByRole("link", { name: "Run history" }).click();
    await page.getByRole("heading", { name: "Run history" }).waitFor();
    assert.equal(
      await page.getByRole("link", { name: /Hold once on retry/ }).count(),
      2,
    );
    await inspect(page, "runs");
    await page.getByRole("link", { name: "Contracts", exact: true }).click();
    await page
      .getByText(/Hold once on retry/)
      .first()
      .click();
    await inspect(page, "contracts");
    const downloading = page.waitForEvent("download");
    await button(page, "Export contract").click();
    const path = join(folder, "policy.json");
    await (await downloading).saveAs(path);
    const exported = await readFile(path, "utf8");
    assert.deepEqual(JSON.parse(exported), original.revisions[0].policy);
    await page.getByRole("link", { name: "Reviews", exact: true }).click();
    await importJson(page, exported);
    assert.equal(
      await page.getByLabel("Reviewer", { exact: true }).inputValue(),
      "",
    );
    await page
      .getByRole("link", { name: "Integration guide", exact: true })
      .click();
    await page.getByRole("heading", { name: "Integration guide" }).waitFor();
    await inspect(page, "guide");
  } finally {
    await page.context().close();
  }
}

try {
  const desktop = await review(1440);
  const mobile = await review(320);
  assert.notEqual(desktop.id, mobile.id);
  await restore(desktop);
  await recheckOrder();
  for (const width of [1440, 320]) {
    const page = await openWorkspace(width);
    try {
      await page.goto(base.href + "#teams");
      await page.getByRole("heading", { name: "Team workspace" }).waitFor();
      await page
        .getByRole("link", { name: /Set up a private workspace/ })
        .waitFor();
      assert.equal(await button(page, "Sign in with WorkOS").count(), 0);
      await inspect(page, "teams-local");
      await page.getByRole("link", { name: "Continue locally" }).click();
      await home(page).waitFor();
    } finally {
      await page.context().close();
    }
  }
  await customReview();
  await roundTrip();
  assert.deepEqual(issues, []);
  console.log(
    "Workspace PASS · two viewport sizes · review, refresh, rejection, restore, order import, versioning, delete and CI round trip ·",
    scans,
    "axe scans ·",
    requests,
    "GET requests",
  );
} finally {
  await browser.close();
}
