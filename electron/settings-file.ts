import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { parse, type AppSettings } from "./app-settings.ts";

const text = (file: string) => { try { return readFileSync(file, "utf8"); } catch { return null; } };
const whole = (t: string | null) => { try { return typeof JSON.parse(t ?? "null") === "object" && t !== null; } catch { return false; } };

/** Virus scanners and backup programs hold a new file for a moment; Windows then refuses to rename it. */
const HELD = new Set(["EPERM", "EBUSY", "EACCES"]), TRIES = 12;
const nap = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function patiently(run: () => void) {
  for (let i = 1; ; i++) try { return run(); } catch (e) { if (i >= TRIES || !HELD.has((e as NodeJS.ErrnoException).code ?? "")) throw e; nap(Math.min(80, 5 * i)); }
}

/**
 * Replaces the file in one step: the new one is written beside it first, so a crash or a power cut leaves either the old
 * settings or the new ones, never half a file. The one before stays as ".old".
 */
export function writeSafely(file: string, content: string, rename: (from: string, to: string) => void = renameSync): void {
  patiently(() => writeFileSync(`${file}.new`, content, { flush: true }));
  if (whole(text(file))) patiently(() => rename(file, `${file}.old`));
  patiently(() => rename(`${file}.new`, file));
}
export function readSettings(file: string): AppSettings {
  const now = text(file);
  return parse(whole(now) ? now : text(`${file}.old`));
}
