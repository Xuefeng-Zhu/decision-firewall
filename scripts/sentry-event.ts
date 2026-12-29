import { open } from "node:fs/promises";
import { readSentryEvent, sentryConfig } from "../server/sentry-read.ts";
import { prepareReplay } from "../server/sentry-replay.ts";

async function loadReplay(path: string, eventId: string) {
  const file = await open(path, "r");
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > 5 * 1024 * 1024)
      throw new Error("Unexpected review size.");
    const bytes = await file.readFile();
    return await prepareReplay(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
      eventId,
    );
  } finally {
    await file.close();
  }
}

async function run(args: string[]) {
  const [project, event, replay] = args;
  if (
    (args.length !== 2 && args.length !== 3) ||
    !/^--project=[1-9][0-9]{0,19}$/.test(project) ||
    !/^--event=[a-f0-9]{32}$/.test(event) ||
    (args.length === 3 && !/^--replay=.+$/.test(replay))
  ) {
    throw new Error(
      "Usage: node --import tsx scripts/sentry-event.ts --project=<id> --event=<event-id> [--replay=<path>]",
    );
  }
  const config = sentryConfig(process.env);
  if (project !== "--project=" + config.projectId)
    throw new Error(
      "The requested development project does not match the configured project.",
    );
  const eventId = event.slice("--event=".length);
  const join = replay
    ? await loadReplay(replay.slice("--replay=".length), eventId).catch(() => {
        throw new Error(
          "Replay rejected. Choose the approved order export containing this baseline event and development intake.",
        );
      })
    : null;
  const evidence = await readSentryEvent(config, eventId);
  console.log(JSON.stringify(join ? join(evidence) : evidence, null, 2));
}

run(process.argv.slice(2)).catch((error) => {
  console.error(
    error instanceof Error
      ? error.message
      : "Could not read the development event.",
  );
  process.exitCode = 2;
});
