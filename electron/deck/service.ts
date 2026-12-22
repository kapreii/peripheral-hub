// Drives the Stream Decks that are plugged in: draws their keys, listens to them and carries out what they are set to.
// It runs in the program itself, so decks go on working while the hub is in the tray.
import { findModelByUsb, type StreamDeck } from "@elgato-stream-deck/core";
import { deckFrom, EMPTY_DECK, keyAt, movedPage, type Deck, type DeckAction, type DeckKey } from "../../src/gear/deck.ts";

export interface FoundDeck { id: string; vendorId: number; productId: number; path: string }
export interface DeckKeyShape { index: number; row: number; column: number; at: { x: number; y: number; width: number; height: number }; /** null: a key without a picture, such as a pedal's. */ size: { width: number; height: number } | null; light: boolean }
export interface DeckView { id: string; name: string; face: { width: number; height: number }; keys: DeckKeyShape[]; dials: number; deck: Deck; page: number; /** busy: another program has it. */ state: "off" | "on" | "busy"; error: string | null }
/** What keys can switch, and whether it is on now. */
export interface LiveStates { mic: boolean; filters: boolean; record: boolean; stream: boolean }
interface Parts {
  find(): Promise<FoundDeck[]>; open(found: FoundDeck): Promise<StreamDeck>; load(id: string): Deck | null; save(id: string, deck: Deck): void;
  /** Carries one action out; says what went wrong. */ act(action: DeckAction): Promise<string | null>;
  /** A key's picture as BGRA pixels of that size. */ pixels(art: string, width: number, height: number): Uint8Array | null;
  live(): LiveStates; changed(): void; log(text: string): void;
}
interface One { found: FoundDeck; deck: Deck; page: number; state: DeckView["state"]; error: string | null; device: StreamDeck | null; drawn: Map<number, string>; shape: Pick<DeckView, "name" | "face" | "keys" | "dials"> }

function shapeOf(f: FoundDeck): One["shape"] | null {
  const m = findModelByUsb(f.vendorId, f.productId); if (!m) return null;
  return { name: m.name, face: { ...m.faceSize }, dials: m.controls.filter((c) => c.type === "encoder").length,
    keys: m.controls.flatMap((c) => (c.type === "button" ? [{ index: c.index, row: c.row, column: c.column, at: { ...c.bounds }, size: c.feedbackType === "lcd" ? { ...c.pixelSize } : null, light: c.feedbackType === "rgb" }] : [])) };
}
const isLit = (a: DeckAction, l: LiveStates) => (a.do === "mic" ? l.mic : a.do === "filters" ? l.filters : a.do === "obs" && a.what === "record" ? l.record : a.do === "obs" && a.what === "stream" ? l.stream : false);
const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as [number, number, number];

export function createDeckService({ find, open, load, save, act, pixels, live, changed, log }: Parts) {
  const decks = new Map<string, One>(); let busy: Promise<unknown> = Promise.resolve();
  /** One thing after the other: a key pressed while a page is being drawn waits its turn. */
  const queue = <T>(run: () => Promise<T>): Promise<T> => { const next = busy.then(run, run); busy = next.catch(() => {}); return next; };

  async function draw(o: One, all = false) {
    const d = o.device; if (!d) return; if (all) o.drawn.clear(); const now = live();
    for (const k of o.shape.keys) {
      if (!k.size && !k.light) continue; const key: DeckKey | null = keyAt(o.deck, o.page, k.index), art = key && (isLit(key.action, now) && key.lit ? key.lit : key.art), want = k.light ? key?.color ?? "" : art ?? "";
      if (o.drawn.get(k.index) === want) continue;
      const px = art && k.size ? pixels(art, k.size.width, k.size.height) : null;
      if (k.light && key) await d.fillKeyColor(k.index, ...rgb(key.color)); else if (px) await d.fillKeyBuffer(k.index, px, { format: "bgra" }); else await d.clearKey(k.index);
      if (o.device !== d) return; o.drawn.set(k.index, want);
    }
  }
  async function connect(o: One) {
    try {
      const d = await open(o.found); o.device = d; o.state = "on"; o.error = null;
      d.on("error", (e) => { log(`deck: ${(e as Error).message ?? e}`); if (o.device !== d) return; o.device = null; o.state = "busy"; o.error = "The deck stopped answering. It is tried again by itself."; void Promise.resolve(d.close()).catch(() => {}); changed(); });
      d.on("down", (c) => { if (c.type === "button") void queue(() => run(o, keyAt(o.deck, o.page, c.index)?.action ?? { do: "none" })); else void queue(() => act({ do: "media", key: "mute" })); });
      d.on("rotate", (_c, amount) => { for (let i = 0; i < Math.min(5, Math.abs(amount)); i++) void queue(() => act({ do: "media", key: amount > 0 ? "louder" : "quieter" })); });
      await d.setBrightness(o.deck.brightness); await draw(o, true);
    } catch (e) { log(`deck: ${(e as Error).message}`); const d = o.device; o.device = null; o.state = "busy"; o.error = "Another program is using this deck, most likely Elgato's own. Close it there (its sign next to the clock, then Quit), and the hub takes over by itself."; if (d) await Promise.resolve(d.close()).catch(() => {}); }
  }
  async function letGo(o: One) { const d = o.device; o.device = null; o.drawn.clear(); if (!d) return; try { await d.resetToLogo(); } catch { /* unplugged */ } try { await d.close(); } catch { /* unplugged */ } }

  /** The deck's own actions are done here, everything else outside. */
  async function run(o: One, a: DeckAction): Promise<string | null> {
    if (a.do === "none") return null;
    if (a.do === "page") { o.page = movedPage(o.page, a.to, o.deck.pages.length); await draw(o); changed(); return null; }
    if (a.do === "brightness") { o.deck = deckFrom({ ...o.deck, brightness: o.deck.brightness + a.by }); save(o.found.id, o.deck); await o.device?.setBrightness(o.deck.brightness); changed(); return null; }
    const wrong = await act(a).catch((e: Error) => e.message); if (wrong) log(`deck: ${wrong}`); await draw(o); return wrong;
  }

  return {
    view: (): DeckView[] => [...decks.values()].map((o) => ({ id: o.found.id, ...o.shape, deck: o.deck, page: o.page, state: o.state, error: o.error })),
    idle: () => queue(async () => {}),
    /** Looks which decks are there, and brings back the ones that are switched on. */
    refresh: () => queue(async () => {
      const found = await find().catch(() => []), before = JSON.stringify([...decks.values()].map((o) => [o.found.id, o.state]));
      for (const [id, o] of decks) if (!found.some((f) => f.id === id)) { decks.delete(id); await letGo(o); }
      for (const f of found) {
        let o = decks.get(f.id); if (!o) { const shape = shapeOf(f); if (!shape) continue; o = { found: f, deck: deckFrom(load(f.id) ?? EMPTY_DECK), page: 0, state: "off", error: null, device: null, drawn: new Map(), shape }; decks.set(f.id, o); }
        o.found = f; if (o.deck.on && !o.device) await connect(o);
      }
      if (JSON.stringify([...decks.values()].map((o) => [o.found.id, o.state])) !== before) changed();
    }),
    /** New settings from the page. */
    set: (id: string, next: unknown) => queue(async () => {
      const o = decks.get(id); if (!o) return; const was = o.deck; o.deck = deckFrom(next); o.page = Math.min(o.page, o.deck.pages.length - 1); save(id, o.deck);
      if (o.deck.on && !o.device) await connect(o); else if (!o.deck.on) { await letGo(o); o.state = "off"; o.error = null; }
      else { if (was.brightness !== o.deck.brightness) await o.device?.setBrightness(o.deck.brightness); await draw(o); }
      changed();
    }),
    show: (id: string, page: number) => queue(async () => { const o = decks.get(id); if (!o) return; o.page = movedPage(o.page, page, o.deck.pages.length); await draw(o); changed(); }),
    press: (id: string, key: number) => queue(async () => { const o = decks.get(id), k = o && keyAt(o.deck, o.page, key); return o && k ? run(o, k.action) : null; }),
    /** Shows on the keys what is switched on now. */
    lights: () => queue(async () => { for (const o of decks.values()) await draw(o); }),
    get active() { return [...decks.values()].some((o) => o.device); },
    stop: () => queue(async () => { for (const o of decks.values()) await letGo(o); }),
  };
}
export type DeckService = ReturnType<typeof createDeckService>;
