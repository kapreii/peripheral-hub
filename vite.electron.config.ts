import { defineConfig } from "vite";
// Bundles the Electron main process (and the firmware code it shares with the page).
export default defineConfig({
  build: {
    ssr: "electron/main.ts",
    outDir: "dist-electron",
    emptyOutDir: true,
    target: "node22",
    rollupOptions: { external: ["electron", "node-hid", "koffi"], output: { entryFileNames: "main.js", chunkFileNames: "[name].js", format: "es" } },
  },
});
