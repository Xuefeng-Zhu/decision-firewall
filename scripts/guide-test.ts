import assert from "node:assert/strict";
import type { Page, Request } from "playwright";
import type { Workspace } from "../shared/model";

export async function testGuide(
  page: Page,
  capture: (name: string) => Promise<void>,
): Promise<void> {
  const originalSize = page.viewportSize();
  const changes: string[] = [];
  const track = (request: Request) => {
    if (request.method() === "POST")
      changes.push(new URL(request.url()).pathname);
  };
  const enter = page.getByRole("button", {
    name: "Guided review",
    exact: true,
  });
  const modal = page.getByRole("dialog", { name: "Guided review" });
  const button = (name: string) =>
    modal.getByRole("button", { name, exact: true });
  const checkStep = async (step: number) => {
    await modal
      .getByRole("region", { name: new RegExp("^Step " + step + " of 4") })
      .waitFor();
    await page.evaluate(() => document.fonts.ready);
    await capture(
      "guide-" +
        step +
        ((await modal.locator("details[open]").count())
          ? "-details"
          : (await modal
                .getByText("Replay both patches", { exact: true })
                .count())
            ? "-approved"
            : ""),
    );
    const sizes = originalSize
      ? [{ width: 320, height: 720 }, originalSize]
      : [];
    for (const size of sizes) {
      await page.setViewportSize(size);
      const fits = await modal.evaluate((dialog) =>
        [
          document.documentElement,
          dialog,
          ...dialog.querySelectorAll(".guided, .guided-controls"),
        ].every((node) => node.scrollWidth <= node.clientWidth + 1),
      );
      assert(fits, "Guided step " + step + " overflows at " + size.width);
    }
  };
  const action = async (name: string, endpoint: string) => {
    const [response] = await Promise.all([
      page.waitForResponse(
        (r) =>
          r.url().endsWith("/api/" + endpoint) &&
          r.request().method() === "POST",
      ),
      button(name).click(),
    ]);
    assert.equal(response.status(), 201);
    return (await response.json()) as Workspace;
  };
  page.on("request", track);
  try {
    await enter.click();
    await checkStep(1);
    assert.match(await modal.innerText(), /HTTP 500.*DuplicateOrderError/);
    assert.match(await modal.innerText(), /Local Sentry SDK.*1 error.*Preview/);
    await button("Review Entire decision").click();
    await checkStep(2);
    await modal.getByText("Verify decision history", { exact: true }).click();
    await modal.getByText("Original instruction", { exact: true }).waitFor();
    assert.match(await modal.innerText(), /src\/orders\/confirm\.mjs/);
    await modal.getByText("Verify decision history", { exact: true }).click();
    assert(await button("Approve v1").isDisabled());
    await modal.getByLabel("Reviewer alias").fill("Guide reviewer");
    assert(await button("Approve v1").isDisabled());
    await modal.getByRole("checkbox").check();
    assert(await button("Approve v1").isEnabled());
    assert.deepEqual(changes, [], "No write before explicit review");
    const approved = await action("Approve v1", "approve");
    assert.equal(approved.contracts.length, 1);
    assert(approved.linked.proof);
    assert.deepEqual(approved.contracts[0].decision, approved.linked);
    assert.equal(approved.contracts[0].reviewer, "Guide reviewer");
    assert.equal(approved.runs.length, 0);
    await button("Replay both patches").waitFor();
    await checkStep(2);
    assert.deepEqual(changes, ["/api/approve"]);
    const compared = await action("Replay both patches", "replay");
    assert.equal(compared.runs.length, 1);
    const run = compared.runs[0];
    assert.equal(run.contractHash, approved.contracts[0].hash);
    assert.deepEqual(
      run.results.map((r) => r.verdict),
      ["failed", "failed", "verified"],
    );
    await checkStep(3);
    const quiet = await modal.innerText();
    for (const text of [
      "Failed",
      "HTTP 200",
      "0 errors",
      "1 of 3",
      "SHP-001",
      "SHP-002",
      "shipment.create",
      "RCPT-1042-2",
    ]) {
      assert(quiet.includes(text), "Quiet patch missing " + text);
    }
    await modal.getByText(/Inspect executed diff/).click();
    assert.equal(
      await modal.locator("pre").textContent(),
      run.results[1].observation.proposal?.diff,
    );
    await checkStep(3);
    await button("Inspect correct fix").click();
    await checkStep(4);
    const fixed = await modal.innerText();
    for (const text of [
      "Verified",
      "HTTP 200",
      "0 errors",
      "3 of 3",
      "SHP-001",
      "receipt.reuse",
    ]) {
      assert(fixed.includes(text), "Correct fix missing " + text);
    }
    assert.doesNotMatch(fixed, /SHP-002|RCPT-1042-2/);
    await button("Inspect replay").click();
    assert.equal(
      await page
        .getByRole("button", { name: /Correct fix.*Verified/ })
        .getAttribute("aria-pressed"),
      "true",
    );
    await enter.click();
    await button("Review Entire decision").click();
    await button("View saved replay").click();
    await button("Inspect correct fix").click();
    await modal.getByRole("link", { name: "Open memory study" }).click();
    await page.waitForURL(/#study$/);
    await modal.waitFor({ state: "hidden" });
    assert.deepEqual(
      changes,
      ["/api/approve", "/api/replay"],
      "Opening existing evidence must be read-only",
    );
  } finally {
    page.off("request", track);
    if (originalSize) await page.setViewportSize(originalSize);
  }
}
