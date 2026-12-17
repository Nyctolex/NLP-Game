import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The client lives under /codenames/ on play.thealexden.com.
export default defineConfig({
  root: "client",
  base: "/codenames/",
  plugins: [react()],
  build: { outDir: "../dist/codenames", emptyOutDir: true, assetsInlineLimit: 0 },
  server: { proxy: { "/codenames/api": { target: "http://127.0.0.1:18787", ws: true } } },
});
