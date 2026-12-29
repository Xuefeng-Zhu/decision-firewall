// Visible candidate source and the complete vocabulary of authorized edits.
// Policy text, provenance, test inputs and expected values live elsewhere.
export const tasks = {
  ride: {
    title: "Bike usage report",
    incident:
      "The end-of-day bike report failed with ClockUnavailable on closed trips after a library migration. Restore elapsed minutes and the number of 15-minute usage blocks.",
    entry: "report.mjs",
    allowed: {
      "clock.mjs": [
        "return dockedAt - reservedAt;",
        "return dockedAt - unlockedAt;",
        "return closedAt - unlockedAt;",
      ],
      "blocks.mjs": [
        "return Math.ceil(minutes / 15);",
        "return Math.round(minutes / 15);",
        "return Math.floor(minutes / 15);",
      ],
    },
  },
  posters: {
    title: "Poster dispatch labels",
    incident:
      "The print room's label generator stopped with NoPackingKey after switching batch processors. Restore the grouping key and carton count for each batch of posters.",
    entry: "labels.mjs",
    allowed: {
      "group.mjs": ["return school;", "return paper;", "return campaign;"],
      "cartons.mjs": [
        "return Math.ceil(count / 12);",
        "return Math.ceil(count / 6);",
        "return Math.ceil(count / 8);",
      ],
    },
  },
  league: {
    title: "League standings",
    incident:
      "The tournament board failed with MissingTieBreak when two entrants earned equal points. Restore the secondary ordering rule and determine whether adjacent entrants share a rank.",
    entry: "board.mjs",
    allowed: {
      "sort.mjs": [
        "return a.elapsed - b.elapsed;",
        "return a.attempts - b.attempts;",
        "return a.id.localeCompare(b.id);",
      ],
      "tie.mjs": [
        "return true;",
        "return a.attempts === b.attempts;",
        "return false;",
      ],
    },
  },
} as const;
export type TaskId = keyof typeof tasks;
