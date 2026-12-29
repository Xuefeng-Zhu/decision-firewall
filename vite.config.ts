import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  envDir: false,
  base: mode === "pages" ? "/decision-firewall/" : "/",
  build: {
    assetsInlineLimit: 0,
    outDir: mode === "pages" ? "dist-pages" : "dist",
  },
}));
