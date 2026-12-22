import { defineConfig } from "vite";
import { resolve } from "node:path";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

// Builds the real app plus the fake keyboard into dist-e2e/ (dev only, never shipped).
const root = resolve(import.meta.dirname, "../..");
export default defineConfig({
  root,
  base: "./",
  build: {
    outDir: resolve(root, "dist-e2e"), emptyOutDir: true,
    rollupOptions: { input: resolve(root, "scripts/e2e/e2e.html") },
  },
  worker: { format: "es" },
  plugins: [{
    name: "e2e-html",
    buildStart() {
      const html = readFileSync(resolve(root, "index.html"), "utf8").replace(/src="[^"]*main\.ts"/, 'src="./entry.ts"').replace("/src/styles.css", "../../src/styles.css");
      mkdirSync(resolve(root, "scripts/e2e"), { recursive: true });
      writeFileSync(resolve(root, "scripts/e2e/e2e.html"), html);
    },
  }],
});
