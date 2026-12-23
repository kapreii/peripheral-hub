// Keyboard profiles kept in the hub: as many as you like, while the keyboard itself holds four. The page reads them from
// the keyboard and checks one completely before it writes it back (importProfile), so this only stores them.
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { writeSafely } from "./settings-file.ts";

export interface SavedProfile { id: string; name: string; savedAt: number; /** A safety copy the hub made by itself, and why. */ auto?: string }
interface Entry extends SavedProfile { profile: object }
export const PROFILES_MAX = 200, AUTO_MAX = 5;
const SIZE_MAX = 200_000;

const isEntry = (v: unknown): v is Entry => { const e = v as Entry | null; return (e?.auto === undefined || typeof e.auto === "string") && typeof e === "object" && e !== null && typeof e.id === "string" && typeof e.name === "string" && typeof e.savedAt === "number" && typeof e.profile === "object" && e.profile !== null; };

export function createProfileLibrary(file: string, now: () => number = Date.now) {
  const read = (): Entry[] => {
    for (const from of [file, `${file}.old`]) {
      try { const list = JSON.parse(readFileSync(from, "utf8")); if (Array.isArray(list)) return list.filter(isEntry); } catch { /* the one before, or none yet */ }
    }
    return [];
  };
  const write = (list: Entry[]) => writeSafely(file, JSON.stringify(list));
  const list = (): SavedProfile[] => read().sort((a, b) => b.savedAt - a.savedAt).map(({ id, name, savedAt, auto }) => ({ id, name, savedAt, ...(auto ? { auto } : {}) }));
  /** The profile's name, once it is one that can be kept. */
  const named = (profile: unknown): string => {
    const p = profile as { name?: unknown; blocks?: unknown } | null;
    if (typeof p !== "object" || p === null || typeof p.name !== "string" || !p.name || p.name.length > 80 || typeof p.blocks !== "object" || JSON.stringify(p).length > SIZE_MAX) throw new Error("That is not a keyboard profile.");
    return p.name;
  };
  return {
    list,
    get: (id: string): unknown => read().find((e) => e.id === id)?.profile ?? null,
    /** Adds a profile, or replaces the one called `over`. */
    save(profile: unknown, over?: string): SavedProfile[] {
      const name = named(profile), all = read(), old = over === undefined ? -1 : all.findIndex((e) => e.id === over), entry: Entry = { id: old < 0 ? randomUUID() : all[old].id, name, savedAt: now(), profile: profile as object };
      if (old < 0 && all.filter((e) => !e.auto).length >= PROFILES_MAX) throw new Error(`The hub keeps up to ${PROFILES_MAX} profiles. Delete one first.`);
      write(old < 0 ? [...all, entry] : all.map((e, i) => (i === old ? entry : e)));
      return list();
    },
    /** Keeps what is about to be replaced or deleted. Only the last few: they are a net, not a collection. */
    keep(profile: unknown, why: string): SavedProfile[] {
      const entry: Entry = { id: randomUUID(), name: named(profile), savedAt: now(), auto: why.slice(0, 120) || "before a change", profile: profile as object }, all = read();
      const old = all.filter((e) => e.auto).sort((a, b) => b.savedAt - a.savedAt).slice(AUTO_MAX - 1);
      write([...all.filter((e) => !old.includes(e)), entry]);
      return list();
    },
    // ---- for the backup of everything
    isOne: (v: unknown): boolean => { try { return isEntry(v) && !!named(v.profile); } catch { return false; } },
    everything: (): object[] => read(),
    /** Adds what is missing; of the same one, the newer stays. */
    take(entries: readonly unknown[]) {
      const all = new Map(read().map((e) => [e.id, e])); for (const e of entries.filter(isEntry)) { const mine = all.get(e.id); if (!mine || mine.savedAt < e.savedAt) all.set(e.id, e); }
      write([...all.values()].sort((a, b) => a.savedAt - b.savedAt).slice(-PROFILES_MAX - AUTO_MAX));
    },
    remove(id: string): SavedProfile[] {
      const all = read(), left = all.filter((e) => e.id !== id);
      if (left.length !== all.length) write(left);
      return list();
    },
  };
}
export type ProfileLibrary = ReturnType<typeof createProfileLibrary>;
