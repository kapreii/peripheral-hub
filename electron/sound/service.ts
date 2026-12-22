// What the page may do with sound devices: look, and change one thing at a time on a device that is really there.
import type { SoundChange, SoundDevice } from "./windows-sound.ts";
import type { SoundFormat } from "./formats.ts";

type Windows = Pick<typeof import("./windows-sound.ts"), "listSound" | "changeSound" | "soundFormats">;
export interface SoundAnswer { devices: SoundDevice[]; error: string | null }

const fraction = (v: unknown) => typeof v === "number" && Number.isFinite(v);
const CHECKS: Record<string, (v: unknown, all: Record<string, unknown>) => boolean> = {
  volume: fraction, muted: (v) => typeof v === "boolean", enhancements: (v) => typeof v === "boolean", isDefault: (v) => v === true, isDefaultForCalls: (v) => v === true,
  channel: (v, all) => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 8 && "volume" in all,
  format: (v) => { const f = v as SoundFormat | null; return !!f && f.rate >= 8000 && f.rate <= 384000 && [16, 24, 32].includes(f.bits) && f.channels >= 1 && f.channels <= 8 && f.float === false; },
};
function isChange(c: unknown): c is SoundChange {
  if (typeof c !== "object" || c === null) return false;
  const all = c as Record<string, unknown>, names = Object.keys(all);
  return (names.length === 1 || (names.length === 2 && "channel" in all && "volume" in all)) && names.every((n) => Object.hasOwn(CHECKS, n) && CHECKS[n](all[n], all));
}

export type SoundService = ReturnType<typeof createSoundService>;
/** `load` brings in the part that talks to Windows, the first time it is needed. */
export function createSoundService(load: () => Promise<Windows>) {
  let trouble: string | null = null;
  const list = async (): Promise<SoundDevice[]> => { try { const all = (await load()).listSound(); trouble = null; return all; } catch (e) { trouble = (e as Error).message; return []; } };
  return {
    list,
    /** Why the list is empty, for the diagnostics. */ trouble: () => trouble,
    async change(id: unknown, change: unknown): Promise<SoundAnswer> {
      const before = await list();
      if (!isChange(change)) return { devices: before, error: "The hub can't change that." };
      if (!before.some((d) => d.id === id)) return { devices: before, error: "That device is not plugged in any more." };
      try { (await load()).changeSound(id as string, change); return { devices: await list(), error: null }; } catch (e) { return { devices: await list(), error: (e as Error).message }; }
    },
    async formats(id: unknown, channels: unknown): Promise<SoundFormat[]> {
      if (typeof id !== "string" || !Number.isInteger(channels)) return [];
      try { return (await load()).soundFormats(id, channels as number); } catch { return []; }
    },
  };
}
