import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

function captions() {
  const srt = readFileSync("docs/v4/film/decision-firewall.srt", "utf8");
  return "WEBVTT\n\n" + srt.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2");
}

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    {
      name: "demo-captions",
      // One source of truth for both the downloadable SRT and the video player.
      generateBundle() {
        this.emitFile({
          type: "asset",
          fileName: "demo.vtt",
          source: captions(),
        });
      },
      configureServer(server) {
        server.middlewares.use("/demo.vtt", (_req, res) => {
          res.writeHead(200, { "Content-Type": "text/vtt; charset=utf-8" });
          res.end(captions());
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
