import { defineConfig } from "vite";
// Bundles the Electron main process (and the firmware code it shares with the page).
export default defineConfig({
  // Small and plain JavaScript, so it goes into the program's own files; only what holds a compiled part stays outside.
  ssr: { noExternal: ["@elgato-stream-deck/core", "eventemitter3", "tslib"] },
  build: {
    ssr: "electron/main.ts",
    outDir: "dist-electron",
    emptyOutDir: true,
    target: "node22",
    rollupOptions: { external: ["electron", "node-hid", "koffi"], output: { entryFileNames: "main.js", chunkFileNames: "[name].js", format: "es" } },
  },
});
