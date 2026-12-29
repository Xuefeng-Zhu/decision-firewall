import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
export function prepareAssets(staging) {
  const out = staging ? "dist-teams/" : "dist-pages/";
  const copy = (path, name) => copyFileSync(path, out + name);
  // Publish a matching cut and caption track at the stable URLs used by the app.
  const media = [
    [
      "decision-firewall.mp4",
      "demo.mp4",
      "13caaff6606ef8b2ebb94d127a9f0d40f3176914696c21f530199050c4ce71e8",
    ],
    [
      "decision-firewall.srt",
      "demo.srt",
      "4069487ebb1cca51b1646ef284c3efc04aafca8c7c023d19270c5b1a4a2fa57f",
    ],
  ];
  for (const [name, , expected] of media) {
    const file = "docs/v4/film/" + name;
    assert.equal(
      createHash("sha256").update(readFileSync(file)).digest("hex"),
      expected,
      "Unexpected film asset: " + name,
    );
  }
  for (const [name, target] of media) copy("docs/v4/film/" + name, target);
  for (const key of ["study", "review"])
    copy("hosted/generated/" + key + ".json", key + ".json");
  if (!staging) writeFileSync(out + ".nojekyll", "");
  const names = [
    "react",
    "react-dom",
    "scheduler",
    "lucide-react",
    "convex",
    "@workos-inc/authkit-react",
    "@workos-inc/authkit-js",
    "@fontsource-variable/geist",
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
  writeFileSync(
    out + "third-party.txt",
    notices.join("\n\n").replace(/[ \t]+$/gm, ""),
  );
  const index = readFileSync(out + "index.html", "utf8");
  assert(
    index.includes("<head>"),
    "Missing location for content security policy",
  );
  const connections = ["'self'"];
  if (staging) {
    const url = new URL(staging.convexUrl);
    assert.equal(url.protocol, "https:");
    assert(url.hostname.endsWith(".convex.cloud"));
    assert.equal(staging.apiHostname, "api.workos.com");
    connections.push("https://api.workos.com", url.origin, "wss://" + url.host);
  }
  const policy =
    "default-src 'self'; connect-src " +
    connections.join(" ") +
    "; style-src 'self' 'unsafe-inline'; base-uri 'none'; object-src 'none'; form-action 'none'";
  writeFileSync(
    out + "index.html",
    index.replace(
      "<head>",
      '<head>\n    <meta http-equiv="Content-Security-Policy" content="' +
        policy +
        '">\n    <meta name="referrer" content="no-referrer">',
    ),
  );
}

if (import.meta.main) prepareAssets();
