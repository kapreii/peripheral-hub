// Keyboard profiles kept in the hub: as many as you like, while the keyboard itself holds four. The page reads them from
// the keyboard and checks one completely before it writes it back (importProfile), so this only stores them.
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { writeSafely } from "./settings-file.ts";

export interface SavedProfile { id: string; name: string; savedAt: number }
interface Entry extends SavedProfile { profile: object }
export const PROFILES_MAX = 200;
const SIZE_MAX = 200_000;

const isEntry = (v: unknown): v is Entry => { const e = v as Entry | null; return typeof e === "object" && e !== null && typeof e.id === "string" && typeof e.name === "string" && typeof e.savedAt === "number" && typeof e.profile === "object" && e.profile !== null; };

export function createProfileLibrary(file: string, now: () => number = Date.now) {
  const read = (): Entry[] => {
    for (const from of [file, `${file}.old`]) {
      try { const list = JSON.parse(readFileSync(from, "utf8")); if (Array.isArray(list)) return list.filter(isEntry); } catch { /* the one before, or none yet */ }
    }
    return [];
  };
  const write = (list: Entry[]) => writeSafely(file, JSON.stringify(list));
  const list = (): SavedProfile[] => read().sort((a, b) => b.savedAt - a.savedAt).map(({ id, name, savedAt }) => ({ id, name, savedAt }));
  return {
    list,
    get: (id: string): unknown => read().find((e) => e.id === id)?.profile ?? null,
    /** Adds a profile, or replaces the one called `over`. */
    save(profile: unknown, over?: string): SavedProfile[] {
      const p = profile as { name?: unknown; blocks?: unknown } | null;
      if (typeof p !== "object" || p === null || typeof p.name !== "string" || !p.name || p.name.length > 80 || typeof p.blocks !== "object" || JSON.stringify(p).length > SIZE_MAX) throw new Error("That is not a keyboard profile.");
      const all = read(), old = over === undefined ? -1 : all.findIndex((e) => e.id === over), entry: Entry = { id: old < 0 ? randomUUID() : all[old].id, name: p.name, savedAt: now(), profile: p };
      if (old < 0 && all.length >= PROFILES_MAX) throw new Error(`The hub keeps up to ${PROFILES_MAX} profiles. Delete one first.`);
      write(old < 0 ? [...all, entry] : all.map((e, i) => (i === old ? entry : e)));
      return list();
    },
    remove(id: string): SavedProfile[] {
      const all = read(), left = all.filter((e) => e.id !== id);
      if (left.length !== all.length) write(left);
      return list();
    },
  };
}
