import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
const out = "dist-pages/";
const copy = (path, name) => copyFileSync(path, out + name);
const file = "docs/v4/film/decision-firewall.mp4";
assert.equal(
  createHash("sha256").update(readFileSync(file)).digest("hex"),
  "ca6b119abb675026ce6dec61049894c12e54e8658ac1414e3c88294cb4cca661",
);
copy(file, "demo.mp4");
copy("docs/v4/film/decision-firewall.srt", "demo.srt");
for (const key of ["study", "review"])
  copy("hosted/generated/" + key + ".json", key + ".json");
writeFileSync(out + ".nojekyll", "");
const names = [
  "react",
  "react-dom",
  "scheduler",
  "lucide-react",
  "@fontsource-variable/inter",
  "@fontsource-variable/jetbrains-mono",
  ...[
    "core",
    "conventions",
    "browser",
    "browser-utils",
    "feedback",
    "replay",
    "replay-canvas",
  ].map((n) => "@sentry/" + n),
];
const notices = names.map(
  (name) =>
    name + "\n\n" + readFileSync("node_modules/" + name + "/LICENSE", "utf8"),
);
writeFileSync(out + "third-party.txt", notices.join("\n\n"));
const index = readFileSync(out + "index.html", "utf8");
const policy =
  "default-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; base-uri 'none'; object-src 'none'; form-action 'none'";
writeFileSync(
  out + "index.html",
  index.replace(
    "<head>",
    '<head>\n    <meta http-equiv="Content-Security-Policy" content="' +
      policy +
      '">\n    <meta name="referrer" content="no-referrer">',
  ),
);
