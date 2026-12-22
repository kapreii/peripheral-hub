import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { parse, type AppSettings } from "./app-settings.ts";

const text = (file: string) => { try { return readFileSync(file, "utf8"); } catch { return null; } };
const whole = (t: string | null) => { try { return typeof JSON.parse(t ?? "null") === "object" && t !== null; } catch { return false; } };

/**
 * Replaces the file in one step: the new one is written beside it first, so a crash or a power cut leaves either the old
 * settings or the new ones, never half a file. The one before stays as ".old".
 */
export function writeSafely(file: string, content: string): void {
  writeFileSync(`${file}.new`, content, { flush: true });
  if (whole(text(file))) renameSync(file, `${file}.old`);
  renameSync(`${file}.new`, file);
}
export function readSettings(file: string): AppSettings {
  const now = text(file);
  return parse(whole(now) ? now : text(`${file}.old`));
}
