import { defineConfig } from "vite";

export default defineConfig({
  // Relative asset paths so the desktop app can load dist/index.html from disk.
  base: "./",
  build: { outDir: "dist", emptyOutDir: true },
  test: { environment: "node", include: ["test/**/*.test.ts"] },
});
