import {
  assertHistory,
  makeContract,
  makeRun,
  variants,
} from "../shared/verify";
import type { History, Workspace } from "../shared/model";
import { observe } from "./observe";
import { referenceRun } from "./reference";
import type { StudyData } from "./study";

const key = "decision-firewall:pages:v1";
async function read<T>(name: "review" | "study"): Promise<T> {
  const r = await fetch(import.meta.env.BASE_URL + name + ".json", {
    credentials: "omit",
    redirect: "error",
  });
  if (!r.ok) throw new Error("Demo data unavailable. Please refresh.");
  return r.json();
}

async function start() {
  const { reference, commentary } = await read<{
    reference: History;
    commentary: string;
  }>("review");
  await assertHistory(reference);
  if (
    reference.contracts.length !== 1 ||
    reference.runs.length !== 1 ||
    reference.runs[0].hash !== referenceRun
  )
    throw new Error("The Convex export differs from the recorded comparison.");
  const linked = reference.contracts[0].decision;
  const proposals = reference.runs[0].results.map(
    ({ observation: o }) => o.proposal!,
  );
  const incident = await observe(proposals[0], crypto.randomUUID());
  const base = {
    reference,
    commentary,
    linked,
    proposals,
    incident,
    engine: "Browser" as const,
    sample: linked,
  };
  let history: History = { contracts: [], runs: [] };
  try {
    const raw = sessionStorage.getItem(key);
    if (raw) {
      const saved = JSON.parse(raw);
      await assertHistory(saved);
      history = saved;
    }
  } catch {
    throw new Error(
      "This tab’s history could not be read. Open a fresh tab with browser storage enabled.",
    );
  }
  function state(): Workspace {
    return { ...base, ...history };
  }
  let saving = false;
  return async (endpoint: string, body?: object) => {
    if (endpoint === "workspace") return state();
    if (saving) throw new Error("Please wait for the active review.");
    const previous = history.contracts.at(-1) ?? null;
    if (!body || !("head" in body) || body.head !== (previous?.hash ?? null))
      throw new Error("Review the latest contract version first.");
    saving = true;
    try {
      let next: History;
      if (endpoint === "approve") {
        const fields = body as Record<string, unknown>;
        if (
          !linked.proof ||
          fields.verifiedCommit !== linked.proof.commit ||
          fields.confirmed !== true ||
          fields.checkpoint !== undefined ||
          fields.useSample ||
          typeof fields.reviewer !== "string" ||
          typeof fields.note !== "string"
        )
          throw new Error(
            "Confirm the verified decision with a synthetic alias.",
          );
        if (Date.now() < Date.parse(linked.recordedAt))
          throw new Error(
            "The device clock predates this checkpoint. Check the date and try again.",
          );
        const contract = await makeContract(
          linked,
          fields.reviewer,
          fields.note,
          previous,
        );
        next = { ...history, contracts: [...history.contracts, contract] };
      } else if (endpoint === "replay" && previous) {
        const id = crypto.randomUUID();
        const observations = [];
        for (const variant of variants)
          observations.push(
            await observe(
              proposals.find((p) => p.variant === variant)!,
              id,
            ),
          );
        const run = await makeRun(observations, previous);
        next = { ...history, runs: [...history.runs, run] };
      } else throw new Error("Choose an approved comparison.");
      await assertHistory(next);
      try {
        sessionStorage.setItem(key, JSON.stringify(next));
      } catch {
        throw new Error(
          "Storage is full or disabled. Export your latest result and start a fresh tab.",
        );
      }
      history = next;
      return state();
    } finally {
      saving = false;
    }
  };
}

let workspace: ReturnType<typeof start> | undefined;
let studies: Promise<StudyData> | undefined;
export async function publicRequest<T>(
  endpoint: string,
  body?: object,
): Promise<T> {
  if (["flash", "study", "repair", "repairs"].includes(endpoint)) {
    const { studyRequest } = await import("./study");
    const data = await (studies ??= read<StudyData>("study").catch((e) => {
      studies = undefined;
      throw e;
    }));
    return (await studyRequest(data, endpoint, body)) as T;
  }
  const dispatch = await (workspace ??= start());
  return (await dispatch(endpoint, body)) as T;
}
