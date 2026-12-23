// The decks' pages and OBS' connection, in a file of their own: pictures of keys make it larger than the settings.
import { readFileSync } from "node:fs";
import { deckFrom, type Deck } from "../../src/gear/deck.ts";
import { writeSafely } from "../settings-file.ts";
import type { ObsConfig } from "./obs.ts";

/** Windows' own way to keep a secret for this user only (Electron's safeStorage). */
export interface Lock { seal(text: string): string; open(sealed: string): string }
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const portFrom = (v: unknown) => (Number.isInteger(v) && (v as number) > 0 && (v as number) < 65536 ? v as number : null);

export function createDeckStore(file: string, lock: Lock) {
  const read = (f: string) => { try { const v = JSON.parse(readFileSync(f, "utf8")) as unknown; return isObject(v) ? v : null; } catch { return null; } };
  const kept = read(file) ?? read(`${file}.old`) ?? {}, decks = new Map<string, Deck>(Object.entries(isObject(kept.decks) ? kept.decks : {}).slice(0, 30).map(([id, d]) => [id, deckFrom(d)]));
  const was = isObject(kept.obs) ? kept.obs : {}; let port = portFrom(was.port) ?? 4455, sealed = typeof was.password === "string" ? was.password : "", open: string | null = null; // open: only for as long as the hub runs
  const write = () => writeSafely(file, JSON.stringify({ decks: Object.fromEntries(decks), obs: { port, password: sealed } }));
  return {
    load: (id: string): Deck | null => decks.get(id) ?? null,
    save(id: string, deck: Deck) { decks.set(id, deck); write(); },
    everything: (): Record<string, Deck> => Object.fromEntries(decks),
    /** Decks from a backup, in place of the ones with the same id. */
    take(all: Record<string, unknown>) { for (const [id, d] of Object.entries(all).slice(0, 30)) if (/^[0-9a-f-]{1,40}$/.test(id)) decks.set(id, deckFrom(d)); write(); },
    /** Is there a deck the hub should look for by itself? */ anyOn: () => [...decks.values()].some((d) => d.on),
    obs(): ObsConfig { if (open !== null) return { port, password: open }; let password = ""; if (sealed) try { password = lock.open(sealed); } catch { /* from another computer or user */ } return { port, password }; },
    setObs(c: unknown) { if (!isObject(c)) return; port = portFrom(c.port) ?? port; if (typeof c.password === "string" && c.password.length < 200) { open = null; try { sealed = c.password ? lock.seal(c.password) : ""; } catch { sealed = ""; open = c.password; } } write(); },
  };
}
export type DeckStore = ReturnType<typeof createDeckStore>;
