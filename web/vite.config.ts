import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  plugins: [react()],
  // PGlite loads its WebAssembly by address, which bundling ahead of time breaks.
  optimizeDeps: { exclude: ["@electric-sql/pglite"] },
  server: { proxy: { "/api": "http://localhost:3000" } },
});
