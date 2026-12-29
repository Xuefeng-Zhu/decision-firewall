import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => ({
  plugins: [react()],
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
