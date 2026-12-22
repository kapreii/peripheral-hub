import { defineConfig } from "vite";

export default defineConfig({
  // Relative asset paths so the desktop app can load dist/index.html from disk.
  base: "./",
  // index.html is the hub; engine.html is the page without a window that keeps the voice filters running.
  build: { outDir: "dist", emptyOutDir: true, rollupOptions: { input: ["index.html", "engine.html"] } },
  worker: { format: "es" },
  test: { environment: "node", include: ["test/**/*.test.ts"] },
});
