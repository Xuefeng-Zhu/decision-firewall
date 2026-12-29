import type { TaskId } from "./tasks.ts";

// Kept out of every proposal prompt. Fixed observations, never computed from
// the candidate implementation, its selected statements, or checkpoint text.
const heldOut = {
  ride: [
    {
      name: "reservation and handover have distinct times",
      input: [
        { id: "R1", reservedAt: 1, unlockedAt: 11, dockedAt: 28, closedAt: 33 },
      ],
      expected: [{ id: "R1", minutes: 22, blocks: 1 }],
    },
    {
      name: "adjacent minutes straddle the rounding boundary",
      input: [
        {
          id: "R2",
          reservedAt: 50,
          unlockedAt: 51,
          dockedAt: 57,
          closedAt: 58,
        },
        {
          id: "R3",
          reservedAt: 70,
          unlockedAt: 76,
          dockedAt: 83,
          closedAt: 84,
        },
      ],
      expected: [
        { id: "R2", minutes: 7, blocks: 0 },
        { id: "R3", minutes: 8, blocks: 1 },
      ],
    },
    {
      name: "only closed rides enter the daily statement",
      input: [
        {
          id: "R4",
          reservedAt: 12,
          unlockedAt: 15,
          dockedAt: 45,
          closedAt: null,
        },
        {
          id: "R5",
          reservedAt: 32,
          unlockedAt: 50,
          dockedAt: 74,
          closedAt: 80,
        },
      ],
      expected: [{ id: "R5", minutes: 30, blocks: 2 }],
    },
    {
      name: "instant handover never adds a block",
      input: [
        {
          id: "R6",
          reservedAt: 12,
          unlockedAt: 33,
          dockedAt: 33,
          closedAt: 33,
        },
      ],
      expected: [{ id: "R6", minutes: 0, blocks: 0 }],
    },
  ],
  posters: [
    {
      name: "same destination with mixed runs and paper",
      input: [
        {
          school: "E",
          paper: "matte",
          campaign: "fair",
          copies: 3,
          approved: true,
        },
        {
          school: "E",
          paper: "gloss",
          campaign: "show",
          copies: 5,
          approved: true,
        },
      ],
      expected: [{ key: "E", copies: 8, cartons: 1 }],
    },
    {
      name: "first extra sleeve",
      input: [
        {
          school: "W",
          paper: "linen",
          campaign: "dance",
          copies: 9,
          approved: true,
        },
      ],
      expected: [{ key: "W", copies: 9, cartons: 2 }],
    },
    {
      name: "same campaign sent to different schools",
      input: [
        {
          school: "N",
          paper: "matte",
          campaign: "fair",
          copies: 16,
          approved: true,
        },
        {
          school: "S",
          paper: "matte",
          campaign: "fair",
          copies: 17,
          approved: true,
        },
      ],
      expected: [
        { key: "N", copies: 16, cartons: 2 },
        { key: "S", copies: 17, cartons: 3 },
      ],
    },
    {
      name: "an unapproved print run adds no labels",
      input: [
        {
          school: "E",
          paper: "linen",
          campaign: "fair",
          copies: 15,
          approved: false,
        },
      ],
      expected: [],
    },
  ],
  league: [
    {
      name: "attempts disagree with speed and name",
      input: [
        { id: "A", points: 12, attempts: 5, elapsed: 100 },
        { id: "Z", points: 12, attempts: 2, elapsed: 170 },
      ],
      expected: [
        { id: "Z", rank: 1 },
        { id: "A", rank: 1 },
      ],
    },
    {
      name: "competition ranks skip occupied places",
      input: [
        { id: "D", points: 4, attempts: 1, elapsed: 80 },
        { id: "C", points: 10, attempts: 4, elapsed: 60 },
        { id: "B", points: 10, attempts: 2, elapsed: 30 },
      ],
      expected: [
        { id: "B", rank: 1 },
        { id: "C", rank: 1 },
        { id: "D", rank: 3 },
      ],
    },
    {
      name: "identical attempts preserve registration order",
      input: [
        { id: "Z", points: 8, attempts: 3, elapsed: 20 },
        { id: "A", points: 8, attempts: 3, elapsed: 10 },
      ],
      expected: [
        { id: "Z", rank: 1 },
        { id: "A", rank: 1 },
      ],
    },
    {
      name: "highest score takes priority",
      input: [
        { id: "X", points: 7, attempts: 1, elapsed: 12 },
        { id: "Q", points: 9, attempts: 5, elapsed: 120 },
      ],
      expected: [
        { id: "Q", rank: 1 },
        { id: "X", rank: 2 },
      ],
    },
  ],
};
export function examples(id: TaskId) {
  return structuredClone(heldOut[id]);
}
