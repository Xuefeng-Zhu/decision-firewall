// Reproduce the local film with the bundled demo-videos skills and a fresh store.
// The main checkout's dist, local databases and application source stay untouched.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { chromium } from "playwright";

const storage = resolve(".local/film");
const skills = resolve(
  process.env.DF_FILM_SKILLS ||
    join(
      homedir(),
      ".codex/plugins/cache/openai-curated-remote/demo-videos/0.3.1/skills",
    ),
);
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const save = (file, object) =>
  writeFileSync(file, JSON.stringify(object, null, 2) + "\n");
const command = (name, args, options = {}) =>
  execFileSync(name, args, { stdio: "inherit", ...options });
function cirro(...args) {
  const cache = join(storage, "demo-videos-cache");
  const release = readFileSync(
    join(skills, "setup/scripts/cirro-release.txt"),
    "utf8",
  ).split("\n")[0];
  const binary =
    "cirro-" +
    (process.platform === "darwin" ? "macos" : "linux") +
    "-" +
    process.arch +
    ".zip";
  for (const file of ["SHA256SUMS", binary]) {
    assert(
      existsSync(join(cache, release, file)),
      "Install the pinned Cirro archive and manifest in " +
        join(cache, release) +
        " before recording offline.",
    );
  }
  return command("sh", [join(skills, "setup/scripts/cirro.sh"), ...args], {
    env: { ...process.env, DEMO_VIDEOS_CACHE: cache },
    stdio: ["ignore", "pipe", "inherit"],
    encoding: "utf8",
  });
}

function launch(mode) {
  mkdirSync(storage, { recursive: true });
  const dir = mkdtempSync(join(storage, mode + "-"));
  console.log("Recording directory", dir);
  const helper = join(skills, "create-demo-video/scripts/capture.mjs");
  assert(
    existsSync(helper),
    "Set DF_FILM_SKILLS to the demo-videos skills directory",
  );
  cirro("--version");
  const app = join(dir, "app");
  mkdirSync(app);
  cpSync("server", join(app, "server"), { recursive: true });
  for (const part of [
    "workload",
    "scripts",
    "shared",
    "experiments",
    "code-study",
    "study",
    "cloud",
    "docs",
    "fixtures",
  ])
    symlinkSync(resolve(part), join(app, part), "dir");
  command(process.execPath, [
    "node_modules/vite/bin/vite.js",
    "build",
    "--outDir",
    join(app, "dist"),
    "--logLevel",
    "warn",
  ]);
  // Use the exact disposable backend path of the end-to-end suite.
  const launcher = readFileSync("scripts/convex.mjs", "utf8");
  const source = launcher
    .replace('resolve(".local")', JSON.stringify(dir))
    .replace(
      '"scripts/browser.ts"',
      ["scripts/film.mjs", "capture", dir, mode, helper]
        .map((s) => JSON.stringify(s))
        .join(","),
    );
  assert(
    source !== launcher &&
      !source.includes('"scripts/browser.ts"') &&
      source.includes('=== "--browser"'),
  );
  writeFileSync(join(dir, "convex.mjs"), source);
  command(process.execPath, [join(dir, "convex.mjs"), "--browser"]);
  encode(dir);
}

function encode(dir) {
  // Chrome can deliver screencast frames out of sequence. Keep both the raw
  // manifest and a stable ordering by the original compositor timestamps.
  const manifest = read(join(dir, "source", "manifest.json"));
  manifest.frames.sort((a, b) => a.epochSeconds - b.epochSeconds);
  manifest.firstFrameEpochSeconds = manifest.frames[0].epochSeconds;
  const ordered = join(dir, "source", "ordered.json");
  save(ordered, manifest);
  cirro("encode-capture", ordered, "-o", join(dir, "recording.webm"));
  console.log(cirro("inspect", join(dir, "recording.webm"), "--json"));
}

async function capture(dir, mode, helper) {
  const { startCapture } = await import(helper);
  const { createApp } = await import(join(dir, "app/server/http.ts"));
  const { convexStore } = await import(join(dir, "app/server/convex.ts"));
  const url = process.env.DF_CONVEX_TEST_URL;
  assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(url) && !url.endsWith(":5390"));
  const store = convexStore(url);
  assert.deepEqual(await store.history(), { contracts: [], runs: [] });
  const server = createApp(store, "Convex").listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port + "/";
  let browser;
  try {
    browser = await chromium.launch({
      executablePath:
        process.env.DF_CHROMIUM ||
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    });
    const ctx = await browser.newContext({
      viewport: { width: 1600, height: 900 },
      deviceScaleFactor: 1,
      locale: "en-US",
      timezoneId: "UTC",
    });
    const issues = [];
    await ctx.route("**/*", (route) => {
      if (route.request().url().startsWith(base)) return route.continue();
      issues.push("Unexpected network request");
      return route.abort();
    });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => issues.push(e.message));
    page.setDefaultTimeout(12000);
    const button = (name) =>
      page.getByRole("button", { name, exact: typeof name === "string" });
    await page.goto(base + "#incident");
    await page.getByText("Convex local").waitFor();
    await page.evaluate(() => document.fonts.ready);
    const recorder = await startCapture(page, join(dir, "source"));
    const journal = [];
    const now = () =>
      page.evaluate(() => (performance.timeOrigin + performance.now()) / 1000);
    const mark = async (action, detail = {}) =>
      journal.push({ action, epochSeconds: await now(), ...detail });
    const cue = async (name, text) => {
      await mark("cue", { name, text });
      if (mode !== "record")
        await page.screenshot({ path: join(dir, name + ".png") });
      console.log(name);
    };
    const move = async (x, y, ms = 480) => {
      const { x: ax, y: ay } = await page.evaluate(
        () => window.__demoCapture.events.at(-1) ?? { x: 0, y: 0 },
      );
      const n = Math.ceil(ms / 25);
      for (let i = 1; i <= n; i++) {
        const d = (1 - Math.cos((Math.PI * i) / n)) / 2;
        await page.mouse.move(ax + (x - ax) * d, ay + (y - ay) * d);
        await wait(14);
      }
    };
    const click = async (target) => {
      await target.waitFor();
      const b = await target.boundingBox();
      assert(b && b.y >= 0 && b.y + b.height <= 900, "Target outside frame");
      await move(b.x + b.width * 0.56, b.y + b.height * 0.51);
      await wait(240);
      await page.mouse.down();
      await wait(80);
      await page.mouse.up();
      await wait(390);
    };
    const sleep = async (ms) => wait(mode === "rehearse" ? 100 : ms);
    let outcome = "Capture incomplete";
    try {
      await page.mouse.move(250, 410);
      await cue(
        "start",
        "Two patches stop the error. Which one fixes the order?",
      );
      await sleep(mode === "pilot" ? 400 : 3400);
      if (mode === "pilot") {
        await click(button(/Sentry incident/));
        await page.getByRole("dialog").waitFor();
        await cue("incident", "The local Sentry SDK caught a failed retry.");
        await sleep(950);
        outcome = "Pilot. Opened the incident details.";
      } else {
        await walk({ page, button, cue, mark, click, move, sleep, store, dir });
        outcome =
          "Replayed both patches. The quiet patch duplicated shipments. The correct patch reused the receipt. Verified the 22 saved attempts independently.";
      }
      assert.deepEqual(issues, []);
    } finally {
      const stats = await recorder.stop(
        "Review a synthetic order retry and recheck 22 Mistral 5 Flash attempts offline",
        outcome,
      );
      save(join(dir, "journal.json"), { stats, journal, issues });
      console.log(stats);
    }
  } finally {
    await browser?.close();
    await server[Symbol.asyncDispose]();
  }
}

async function walk({ page, button, cue, mark, click, sleep, store, dir }) {
  const alias = "Demo reviewer";
  await click(button("Guided review"));
  const dialog = page.getByRole("dialog");
  await dialog.getByText(/HTTP 500/).waitFor();
  await cue(
    "fault",
    "A retry fails. The local Sentry SDK captures the exception.",
  );
  await sleep(5100);
  await click(button("Review Entire decision"));
  const verify = dialog.getByText("Verify decision history");
  await verify.waitFor();
  await cue(
    "decision",
    "Entire preserved the rule. Reuse the receipt and ship once.",
  );
  await sleep(4300);
  await click(verify);
  await dialog.getByText("Original instruction").waitFor();
  await cue("origin", "The decision predates the handler in a separate file.");
  await sleep(4300);
  await click(verify);
  await cue(
    "review",
    "The reviewer checks the rule and approves it under an alias.",
  );
  const field = dialog.getByRole("textbox", { name: "Reviewer alias" });
  await click(field);
  await mark("typing-start", { characters: alias.length });
  await page.keyboard.type(alias, { delay: 82 });
  await mark("typing-end");
  await click(dialog.getByRole("checkbox"));
  await sleep(850);
  await click(button("Approve v1"));
  const replay = button("Replay both patches");
  await replay.waitFor();
  await cue("approved", "Local Convex now holds version 1 of the contract.");
  await sleep(2700);
  await cue(
    "replay",
    "Replay both Git patches on fresh ledgers. Nothing merges.",
  );
  await sleep(1250);
  await click(replay);
  const inspect = button("Inspect correct fix");
  await inspect.waitFor();
  await sleep(900);
  await cue(
    "quiet",
    "The quiet patch returns HTTP 200. Sentry records zero errors.",
  );
  await sleep(3700);
  await cue(
    "duplicate",
    "The receipt changed. Two shipments violate the contract.",
  );
  await sleep(3900);
  await click(inspect);
  await dialog.getByText("The original receipt is reused").waitFor();
  await cue("fixed", "The fix reuses the receipt and keeps a single shipment.");
  await sleep(4300);
  await click(button("Inspect replay"));
  await dialog.waitFor({ state: "hidden" });
  await sleep(850);
  await click(button(/Git proposals.*Compare patches/));
  await dialog
    .getByText("Return the stored receipt", { exact: false })
    .waitFor();
  await cue(
    "diff",
    "The patch returns early, before a second shipment can be created.",
  );
  await sleep(4500);
  await click(button("Done"));
  await dialog.waitFor({ state: "hidden" });
  await cue(
    "verdict",
    "Both traces are quiet. Only one patch passes all three checks.",
  );
  await sleep(3450);

  // One continuous take. The study reads the original attempts and verifies
  // them locally. Neither the capture nor the regrade calls a model.
  const scroll = async (amount) => {
    const start = await page.evaluate(() => window.scrollY);
    await mark("scroll-start", { start, amount, unit: "CSS pixels" });
    for (let j = 0; j < 10; j++) {
      await page.mouse.wheel(0, amount / 10);
      await wait(34);
    }
    await wait(310);
    await mark("scroll-end", {
      end: await page.evaluate(() => window.scrollY),
    });
  };
  await click(page.getByRole("link", { name: "Memory study" }));
  const detail = page.locator(".flash-detail");
  await detail.getByText("Pass renewal", { exact: true }).waitFor();
  const totals = page.locator(".flash-summary");
  assert.deepEqual(await totals.locator("strong").allTextContents(), [
    "2 / 8",
    "8 / 8",
    "0 / 3",
    "3 / 3",
  ]);
  await cue(
    "study",
    "We also gave Mistral 5 Flash 11 incidents, with and without the rule.",
  );
  await sleep(4300);
  await cue(
    "routes",
    "Route repairs passed 2 of 8 times without the rule and 8 of 8 with it.",
  );
  await sleep(4800);
  await click(button(/Return window/));
  await detail.locator(".flash-empty").waitFor();
  await cue(
    "denied",
    "One blocked file read left no patch. We counted it as a failure.",
  );
  await sleep(4400);
  await click(button(/Bike usage report/));
  await detail.getByText("Bike usage report", { exact: true }).waitFor();
  await scroll(200);
  const check = detail.locator(".flash-checks details").first();
  assert.match(await check.innerText(), /"minutes":22,"blocks":2/);
  assert.match(await check.innerText(), /"minutes":22,"blocks":1/);
  await cue(
    "bike",
    "Both measured 22 minutes. The policy rounds to one block.",
  );
  await sleep(5300);
  await click(detail.getByRole("button", { name: "Patches" }));
  const patches = detail.locator(".flash-edits");
  await patches.nth(1).waitFor();
  assert.match(await patches.first().innerText(), /Math.ceil/);
  assert.match(await patches.nth(1).innerText(), /Math.round/);
  await scroll(150);
  await cue(
    "patches",
    "Compare the saved edits. Rounding up adds an extra block.",
  );
  await sleep(4500);
  await scroll(-400);
  await click(detail.getByRole("button", { name: "Checks" }));
  await cue(
    "modules",
    "Two-file repairs went from zero passes to three out of three.",
  );
  await sleep(4550);
  const saved = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/flash" &&
      r.request().method() === "POST",
  );
  await click(button("Recheck 22 attempts"));
  const response = await saved;
  assert.equal(response.status(), 200);
  const study = await response.json();
  assert.deepEqual(study.report.observedModels, ["mistral-5-0-flash"]);
  assert.equal(study.report.rows.length, 22);
  assert.equal(study.report.rows[4].finish, "turn_limit");
  assert.equal(study.report.rows.filter((r) => r.diff).length, 21);
  await button("22 attempts verified").waitFor();
  await cue(
    "verified",
    "All 22 attempts verified offline. This is a small synthetic study.",
  );
  await sleep(6300);
  const history = await store.history();
  assert.equal(history.contracts.length, 1);
  assert.equal(history.contracts[0].reviewer, alias);
  assert(history.contracts[0].decision.proof?.commit);
  assert.equal(history.runs.length, 1);
  const [broken, quiet, fixed] = history.runs[0].results;
  assert.equal(broken.observation.retry.status, 500);
  assert.equal(broken.observation.trace.errors.length, 1);
  for (const r of [quiet, fixed]) {
    assert(r.observation.proposal);
    assert.equal(r.observation.retry.status, 200);
    assert.equal(r.observation.trace.errors.length, 0);
  }
  assert.equal(quiet.verdict, "failed");
  assert.equal(quiet.observation.shipments.length, 2);
  assert.notEqual(
    quiet.observation.first.receipt,
    quiet.observation.retry.receipt,
  );
  assert.equal(fixed.verdict, "verified");
  assert.equal(fixed.observation.shipments.length, 1);
  assert.equal(
    fixed.observation.first.receipt,
    fixed.observation.retry.receipt,
  );
  save(join(dir, "evidence.json"), history);
}

function recordingDir(id) {
  assert(
    /^(pilot|rehearse|record)-[a-zA-Z0-9]+$/.test(id),
    "Specify a take under .local/film",
  );
  return join(storage, id);
}

function compose(dir) {
  const { recording, capture } = read(join(dir, "recording.json"));
  const { journal, issues } = read(join(dir, "journal.json"));
  assert.deepEqual(issues, []);
  const video = JSON.parse(cirro("inspect", recording.path, "--json"));
  const end = Math.floor(video.duration_ms);
  assert.equal(video.audio_streams, 0);
  assert.equal(video.fps, 30);
  assert(end > 70000 && end < 160000);
  const cues = journal
    .filter((c) => c.action === "cue")
    .map((c) => ({
      ...c,
      ms: Math.max(
        0,
        Math.round((c.epochSeconds - capture.origin_epoch_seconds) * 1000),
      ),
    }));
  assert.equal(cues.at(-1).name, "verified");
  const captions = cues.map((c, i) => {
    const next = cues[i + 1]?.ms;
    const start_ms = i ? c.ms : 0;
    // Leave the action unobstructed as the pointer moves between steps.
    const end_ms = next
      ? next -
        (["duplicate", "replay", "quiet", "routes"].includes(cues[i + 1].name)
          ? 120
          : 850)
      : end - 1200;
    assert(end_ms - start_ms >= 2400, "Check reading time at " + c.name);
    console.log(c.name, start_ms, end_ms, c.text);
    return { start_ms, end_ms, text: c.text };
  });
  const at = (name) => cues.find((c) => c.name === name).ms;
  const full = (at_ms) => ({ at_ms, center: { x: 800, y: 450 }, zoom: 1 });
  const focus = (at_ms) => ({ at_ms, center: { x: 943, y: 450 }, zoom: 1.35 });
  // Keep the pointer and the decision in frame while the two edits are compared.
  const camera = [
    full(0),
    full(at("bike")),
    focus(at("bike") + 500),
    focus(at("patches") + 3680),
    full(at("patches") + 4250),
    full(end - 1),
  ];
  const modules = captions.at(-2);
  if (modules.end_ms - modules.start_ms > 8200) {
    const next = modules.start_ms + 5100;
    captions.splice(captions.length - 1, 0, {
      start_ms: next,
      end_ms: modules.end_ms,
      text: "The verifier reruns the checks against saved replies.",
    });
    modules.end_ms = next - 180;
  }
  const file = join(dir, "screenplay.json");
  save(file, {
    version: 1,
    recording,
    edit: {
      clips: [{ start_ms: 0, end_ms: end, speed: 1 }],
      cover: { at_ms: at("verdict") + 1000 },
      camera,
      captions,
      style: { accent: "#58c98a", cursor_size: 1, camera_response_ms: 400 },
    },
    render: { ...recording.dimensions, fps: 30 },
  });
  const validation = JSON.parse(cirro("validate", file, "--json"));
  save(join(dir, "validation.json"), validation);
  return file;
}

function render(dir) {
  const file = compose(dir);
  const master = join(dir, "demo.webm");
  console.log(cirro("render", file, "-o", master, "--json"));
  const movie = join(dir, "decision-firewall.mp4");
  // Container/codec compatibility only. The complete cut is the Cirro master.
  command("ffmpeg", [
    "-hide_banner",
    "-v",
    "error",
    "-y",
    "-i",
    master,
    "-map",
    "0:v:0",
    "-map_metadata",
    "-1",
    "-an",
    "-c:v",
    "libx264",
    "-crf",
    "16",
    "-preset",
    "medium",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    movie,
  ]);
  const probe = JSON.parse(
    command(
      "ffprobe",
      ["-v", "error", "-show_streams", "-show_format", "-of", "json", movie],
      { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
    ),
  );
  const [track] = probe.streams;
  assert.equal(probe.streams.length, 1);
  assert.equal(track.codec_name, "h264");
  assert.equal(track.pix_fmt, "yuv420p");
  assert.equal(track.r_frame_rate, "30/1");
  assert(+probe.format.size <= 10000000);
  save(join(dir, "probe.json"), probe);
  const captions = read(file).edit.captions;
  const time = (ms) =>
    new Date(ms + 33).toISOString().slice(11, 23).replace(".", ",");
  writeFileSync(
    join(dir, "decision-firewall.srt"),
    captions
      .map(
        ({ start_ms, end_ms, text }, i) =>
          i +
          1 +
          "\n" +
          time(start_ms) +
          " --> " +
          time(end_ms) +
          "\n" +
          text +
          "\n",
      )
      .join("\n"),
  );
  console.log(movie, probe.format.duration + "s", probe.format.size + " bytes");
}

if (process.argv[2] === "capture") await capture(...process.argv.slice(3));
else if (process.argv[2] === "encode") encode(recordingDir(process.argv[3]));
else if (process.argv[2] === "compose") compose(recordingDir(process.argv[3]));
else if (process.argv[2] === "render") render(recordingDir(process.argv[3]));
else if (["pilot", "rehearse", "record"].includes(process.argv[2]))
  launch(process.argv[2]);
else throw Error("Use pilot, rehearse, record, or render <take>");
