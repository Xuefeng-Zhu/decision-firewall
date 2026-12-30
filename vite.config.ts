import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Public and local builds use the same reviewed media, even in a clean checkout.
const film = "docs/v7/demo";
const youtubeId = "HwnNiOMcHgY";
const hashes = {
  mp4: "f7ae3266e28519289d2d4634171635e2c20dd69d6e24d8eb1f5ba4408c6f5de0",
  srt: "e097c87edca8b6608ce11ca637664148ee6aaac53c275428eb0a71a1e84ca022",
};

function media(ext: "mp4" | "srt") {
  const data = readFileSync(film + "." + ext);
  assert.equal(
    createHash("sha256").update(data).digest("hex"),
    hashes[ext],
    "Unexpected demo film asset: " + ext,
  );
  return data;
}

function captions(srt: Buffer) {
  return (
    "WEBVTT\n\n" +
    srt
      .toString("utf8")
      .replace(/^\uFEFF/, "")
      .replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2")
  );
}

export default defineConfig(({ mode }) => ({
  define: {
    "import.meta.env.DEMO_DURATION": JSON.stringify("1:25"),
    "import.meta.env.DEMO_YOUTUBE": JSON.stringify(
      "https://youtu.be/" + youtubeId,
    ),
    "import.meta.env.DEMO_BURNED_CAPTIONS": true,
  },
  plugins: [
    react(),
    {
      name: "demo-film",
      generateBundle() {
        const srt = media("srt");
        this.emitFile({
          type: "asset",
          fileName: "demo.mp4",
          source: media("mp4"),
        });
        this.emitFile({ type: "asset", fileName: "demo.srt", source: srt });
        this.emitFile({
          type: "asset",
          fileName: "demo.vtt",
          source: captions(srt),
        });
      },
      configureServer(server) {
        const base = server.config.base;
        server.middlewares.use(base + "demo.vtt", (_req, res) => {
          res.writeHead(200, { "Content-Type": "text/vtt; charset=utf-8" });
          res.end(captions(media("srt")));
        });
        server.middlewares.use((req, _res, next) => {
          if (req.url === base + "demo.mp4" || req.url === base + "demo.srt")
            req.url = base + film + req.url.slice(-4);
          next();
        });
      },
    },
  ],
  // Public builds never inherit the developer's VITE_* cloud settings.
  // The loopback Teams launcher injects only two validated public identifiers.
  envDir: false,
  envPrefix: [],
  base: mode === "pages" ? "/decision-firewall/" : "/",
  build: {
    assetsInlineLimit: 0,
    outDir: mode === "pages" ? "dist-pages" : "dist",
  },
}));
