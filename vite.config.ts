import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Select one complete pair per build. A clean checkout keeps the pinned offline film.
const delivery = ".local/film5/delivery/Decision-Firewall";
const current = existsSync(delivery + ".mp4") && existsSync(delivery + ".srt");
const film = current ? delivery : "docs/v4/film/decision-firewall";
const youtubeId = current ? "JkhZpWntfMk" : "A-WxZ7Lu1vY";
const hashes = current
  ? {
      mp4: "f290121a555f4646576305a8acf4366c8d78ce69fad6bc0dacc6ba697275751d",
      srt: "0f9ffeb269fd6c663fdc71b24b08993a55404300ee3c1ae55058fb52fa444385",
    }
  : {
      mp4: "13caaff6606ef8b2ebb94d127a9f0d40f3176914696c21f530199050c4ce71e8",
      srt: "4069487ebb1cca51b1646ef284c3efc04aafca8c7c023d19270c5b1a4a2fa57f",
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
    "import.meta.env.DEMO_DURATION": JSON.stringify(current ? "2:10" : "1:40"),
    "import.meta.env.DEMO_YOUTUBE": JSON.stringify(
      "https://youtu.be/" + youtubeId,
    ),
    "import.meta.env.DEMO_BURNED_CAPTIONS": current,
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
