// The parts of the desktop shell that are used as they are.
import { cpSync } from "node:fs";
cpSync("electron/preload.cjs", "dist-electron/preload.cjs");
cpSync("electron/engine-preload.cjs", "dist-electron/engine-preload.cjs");
cpSync("electron/icons", "dist-electron/icons", { recursive: true });
