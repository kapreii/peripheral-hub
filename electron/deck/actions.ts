// What a deck's key sets off. Every action was checked before it got here (actionFrom in src/gear/deck.ts).
import { hotkey, type DeckAction } from "../../src/gear/deck.ts";
import type { SoundAnswer } from "../sound/service.ts";
import type { SoundDevice } from "../sound/windows-sound.ts";
import { hotkeyEvents, mediaEvents, textEvents, type KeyEvent } from "./keys.ts";
import type { Obs } from "./obs.ts";

interface Parts {
  openPath(path: string): Promise<string>; openAddress(url: string): Promise<void>; send(events: readonly KeyEvent[]): boolean;
  sound: { list(): Promise<SoundDevice[]>; change(id: string, change: { muted: boolean }): Promise<SoundAnswer> };
  toggleFilters(): string | null; play(file: string, volume: number): Promise<string | null>; obs: Pick<Obs, "run">; wait?(ms: number): Promise<void>;
}
const REFUSED = "Windows did not let the hub press keys. That happens while a program that runs as administrator is in front.";

export function createActions({ openPath, openAddress, send, sound, toggleFilters, play, obs, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }: Parts) {
  return async function act(a: DeckAction): Promise<string | null> {
    switch (a.do) {
      case "open": {
        if (!/^[a-z]:[\\/]/i.test(a.target)) { await openAddress(a.target); return null; }
        return (await openPath(a.target)) ? `${a.target.split(/[\\/]/).at(-1)} could not be opened. Was it moved or deleted?` : null;
      }
      case "keys": {
        // Held for a moment: games look at the keyboard only every few milliseconds.
        const h = hotkey(a.keys); if (!h) return null; const all = hotkeyEvents(h.codes), half = all.length / 2; const down = send(all.slice(0, half)); await wait(40); const up = send(all.slice(half)); return down && up ? null : REFUSED;
      }
      case "media": return send(mediaEvents(a.key)) ? null : REFUSED;
      case "text": return send(textEvents(a.text)) ? null : REFUSED;
      case "mic": { const mic = (await sound.list()).find((d) => d.flow === "in" && d.isDefault); return mic ? (await sound.change(mic.id, { muted: !mic.muted })).error : "Windows has no microphone to mute."; }
      case "filters": return toggleFilters();
      case "sound": return play(a.file, a.volume);
      case "obs": return obs.run(a.what, a.name);
      default: return null; // pages and brightness are the deck's own (service.ts)
    }
  };
}
