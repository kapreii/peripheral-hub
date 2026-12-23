// Brings the decks to life in the program: finds them, keeps them connected, and connects their keys with Windows, OBS,
// the microphone, the voice filters and the soundboard. Only loaded once a deck is there or was switched on.
import type { SoundService } from "../sound/service.ts";
import { createActions } from "./actions.ts";
import { findDecks, openDeck } from "./hid.ts";
import { sendKeys } from "./keys.ts";
import { createObs, type ObsState } from "./obs.ts";
import { createDeckService, type DeckView } from "./service.ts";
import type { DeckStore } from "./store.ts";

export interface DecksView { decks: DeckView[]; obs: ObsState & { port: number; hasPassword: boolean } }
interface Parts {
  store: DeckStore; sound: SoundService; pixels(art: string, width: number, height: number): Uint8Array | null; toJpeg(rgba: Uint8Array, width: number, height: number): Uint8Array;
  openPath(path: string): Promise<string>; openAddress(url: string): Promise<void>; filtersOn(): boolean; toggleFilters(): string | null; play(file: string, volume: number): Promise<string | null>;
  changed(): void; log(text: string): void;
}
const LOOK_MS = 5000, LIGHTS_MS = 1500, OBS_MS = 20_000;

export function createDecks({ store, sound, pixels, toJpeg, openPath, openAddress, filtersOn, toggleFilters, play, changed, log }: Parts) {
  let micMuted = false;
  const obs = createObs({ socket: (url) => new WebSocket(url) as never, config: () => store.obs(), changed: () => { void service.lights(); changed(); } });
  const lookAtMic = async () => { micMuted = (await sound.list()).find((d) => d.flow === "in" && d.isDefault)?.muted ?? false; };
  const carryOut = createActions({ openPath, openAddress, send: sendKeys, sound, toggleFilters, play, obs });
  /** The key that muted the microphone shows it right away; other ways to mute it are noticed by the timer below. */
  const act: typeof carryOut = async (a) => { const wrong = await carryOut(a); if (a.do === "mic") await lookAtMic(); return wrong; };
  const service = createDeckService({ find: findDecks, open: (f) => openDeck(f, toJpeg), load: store.load, save: store.save, act, pixels, live: () => ({ mic: micMuted, filters: filtersOn(), record: obs.state.record, stream: obs.state.stream }), changed, log });
  const uses = (what: string) => service.view().some((d) => d.state === "on" && d.deck.pages.some((p) => Object.values(p.keys).some((k) => k.action.do === what)));
  // Decks are looked for while one that is switched on is missing; a pulled out one says so itself.
  const timers = [
    setInterval(() => { const v = service.view(); if (store.anyOn() && (!v.length || v.some((d) => d.deck.on && d.state !== "on"))) void service.refresh(); }, LOOK_MS),
    setInterval(() => { if (!service.active) return; void (async () => { if (uses("mic")) await lookAtMic(); await service.lights(); })().catch((e: Error) => log(`deck: ${e.message}`)); }, LIGHTS_MS),
    setInterval(() => { if (!obs.state.connected && uses("obs")) void obs.connect(); }, OBS_MS),
  ];
  return {
    async view(): Promise<DecksView> { await service.refresh(); const c = store.obs(); return { decks: service.view(), obs: { ...obs.state, port: c.port, hasPassword: !!c.password } }; },
    now(): DecksView { const c = store.obs(); return { decks: service.view(), obs: { ...obs.state, port: c.port, hasPassword: !!c.password } }; },
    set: service.set, show: service.show, press: service.press,
    async setObs(c: unknown) { store.setObs(c); obs.close(); await obs.connect(); changed(); }, obsLists: () => obs.lists(),
    async stop() { timers.forEach(clearInterval); obs.close(); await service.stop(); },
  };
}
export type Decks = ReturnType<typeof createDecks>;
