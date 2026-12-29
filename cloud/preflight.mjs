import { body, collect } from "./client.mjs";
if (process.argv[2] !== "--allow-free-synthetic")
  throw Error("Explicit synthetic cloud approval required");
const q = body(
  [
    {
      role: "system",
      content: "Return a single JSON object with the required key.",
    },
    { role: "user", content: 'What is 2 + 2? Set "answer" to the result.' },
  ],
  {
    type: "object",
    properties: { answer: { enum: [3, 4, 5] } },
    required: ["answer"],
    additionalProperties: false,
  },
);
console.log(collect("cloud/preflight", q));
