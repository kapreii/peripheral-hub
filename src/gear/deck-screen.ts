// Everything the Stream Deck screen does. Each change is saved at once, and the deck shows it.
import type { DecksView } from "../../electron/deck/host.ts";
import type { DeckView } from "../../electron/deck/service.ts";
import { actionFrom, addPage, hotkey, HOTKEY_HELP, KEY_COLOR, keyAt, MEDIA, removePage, setKey, type Deck, type DeckAction, type DeckKey, type MediaKey, type ObsWhat } from "./deck.ts";
import type { RawHid } from "../core/all-devices.ts";

export interface DecksBridge {
  list(): Promise<DecksView>; set(id: string, deck: Deck): Promise<void>; show(id: string, page: number): Promise<void>; press(id: string, key: number): Promise<string | null>;
  setObs(c: { port?: number; password?: string }): Promise<void>; obsLists(): Promise<{ scenes: string[]; inputs: string[] }>; choose(what: "open" | "sound"): Promise<string | null>; onChanged(run: (v: DecksView) => void): void;
}
/** What a key is becoming while something about it is still missing. */
export type Draft = { [K in DeckAction["do"]]: { do: K } & Partial<Omit<Extract<DeckAction, { do: K }>, "do">> }[DeckAction["do"]];
export interface DeckScreenView { deck: DeckView; obs: DecksView["obs"]; key: number | null; draft: Draft; lists: { scenes: string[]; inputs: string[] } | null; confirmDelete: boolean }
interface Parts { bridge?: DecksBridge; root: HTMLElement; draw(): void; say(text: string): void; problem(text: string): void; paint(k: DeckKey, lit: boolean): Promise<string>; readPicture(file: File | null | undefined): Promise<string | null> }

const ELGATO = 0x0fd9, CORSAIR = 0x1b1c;
const MEDIA_SIGN: Record<MediaKey, string> = { play: "play", next: "next", previous: "previous", stop: "stop", louder: "louder", quieter: "quieter", mute: "mute" };
const fileTitle = (path: string) => (path.split(/[\\/]/).at(-1) ?? "").replace(/\.[^.]+$/, "").slice(0, 40);
/** The sign and title a key gets with its action, until the user gives it others. */
export function suggest(a: DeckAction, pages: readonly string[]): { title: string; icon: string | null } {
  switch (a.do) {
    case "none": return { title: "", icon: null }; case "open": return /^[a-z]:/i.test(a.target) ? { title: fileTitle(a.target), icon: "app" } : { title: /^https?:/i.test(a.target) ? a.target.replace(/^https?:\/\/(www\.)?/i, "").split(/[/?#]/)[0].slice(0, 40) : "Open", icon: /^https?:/i.test(a.target) ? "web" : "game" };
    case "keys": return { title: a.keys, icon: "keys" }; case "text": return { title: "Text", icon: "text" }; case "media": return { title: MEDIA.find(([k]) => k === a.key)![1].replace("Play or pause", "Play"), icon: MEDIA_SIGN[a.key] }; case "mic": return { title: "Mic", icon: "mic" }; case "filters": return { title: "Filters", icon: "filters" };
    case "sound": return { title: fileTitle(a.file), icon: "horn" }; case "page": return a.to === "next" ? { title: "Next", icon: "right" } : a.to === "previous" ? { title: "Back", icon: "left" } : { title: pages[a.to] ?? "Page", icon: "page" }; case "brightness": return a.by > 0 ? { title: "Brighter", icon: "bulb" } : { title: "Darker", icon: "dim" };
    case "obs": return a.what === "scene" ? { title: a.name, icon: "scene" } : a.what === "mute" ? { title: a.name, icon: "mic" } : { record: { title: "Record", icon: "record" }, stream: { title: "Live", icon: "stream" }, replay: { title: "Replay", icon: "replay" } }[a.what];
  }
}
/** Where a new action starts; the ones that need nothing more are complete right away. */
const START: Record<DeckAction["do"], Draft> = { none: { do: "none" }, open: { do: "open" }, keys: { do: "keys" }, text: { do: "text" }, media: { do: "media", key: "play" }, mic: { do: "mic" }, filters: { do: "filters" }, sound: { do: "sound", volume: 80 }, page: { do: "page", to: "next" }, brightness: { do: "brightness", by: 10 }, obs: { do: "obs", what: "record", name: "" } };

export function createDeckScreen({ bridge, draw, say, problem, paint, readPicture }: Parts) {
  let decks: DeckView[] = [], obs: DecksView["obs"] = { connected: false, error: null, record: false, stream: false, port: 4455, hasPassword: false }, view: DeckScreenView | null = null, seen = "";
  function take(v: DecksView): boolean {
    const now = JSON.stringify(v); if (now === seen) return false; seen = now; decks = v.decks; obs = v.obs;
    if (view) { const d = decks.find((x) => x.id === view!.deck.id); if (d) { const turned = d.page !== view.deck.page; view.deck = d; view.obs = obs; if (turned) { view.key = null; view.confirmDelete = false; } } else { view.deck = { ...view.deck, state: "busy", error: "The deck is not plugged in any more." }; view.obs = obs; } }
    return true;
  }
  bridge?.onChanged((v) => { if (take(v)) draw(); });
  const load = async () => { if (bridge && take(await bridge.list())) draw(); };
  const key = () => (view && view.key !== null ? keyAt(view.deck.deck, view.deck.page, view.key) : null), names = () => view!.deck.deck.pages.map((p) => p.name);
  async function save(next: Deck) { if (!view || !bridge) return; view.deck = { ...view.deck, deck: next }; draw(); await bridge.set(view.deck.id, next); await load(); }
  async function saveKey(k: DeckKey | null) {
    const v = view; if (!v || v.key === null) return; if (!k) return save(setKey(v.deck.deck, v.deck.page, v.key, null)); const at = v.key, page = v.deck.page, shown = v.deck.keys.find((x) => x.index === at)?.size, [art, lit] = shown ? await Promise.all([paint(k, false), paint(k, true)]) : [null, null];
    if (view === v) await save(setKey(v.deck.deck, page, at, { ...k, art, lit }));
  }
  /** A new or changed action. An unfinished one is only remembered on the screen. */
  async function act(draft: Draft) {
    const v = view!; v.draft = draft; const a = actionFrom(draft), old = key(); if (a.do === "none") { if (draft.do === "none" && old) return saveKey({ ...old, action: a }); return draw(); }
    const was = old ? suggest(old.action, names()) : null, now = suggest(a, names());
    await saveKey({ color: KEY_COLOR, picture: null, art: null, lit: null, ...old, title: !old || !old.title || old.title === was!.title ? now.title : old.title, icon: !old || !old.icon || old.icon === was!.icon ? now.icon : old.icon, action: a });
  }
  const lists = async () => { const v = view; if (!v || !bridge) return; const l = await bridge.obsLists().catch(() => null); if (view === v && l) { v.lists = l; draw(); } };

  return {
    get decks() { return decks; }, get view() { return view; },
    /** Decks are only asked about when something of their makers is plugged in. */
    async refresh(raw: readonly RawHid[]) { if (raw.some((d) => d.vendorId === ELGATO || d.vendorId === CORSAIR) || decks.length) await load().catch(() => {}); },
    async open(id: string) { const d = decks.find((x) => x.id === id); if (!d) return; view = { deck: d, obs, key: null, draft: { do: "none" }, lists: null, confirmDelete: false }; draw(); if (obs.connected) void lists(); },
    close() { view = null; },
    async click(action: string, d: DOMStringMap): Promise<boolean> {
      const v = view; if (!action.startsWith("deck-")) return false; if (!v || !bridge) return true; const deck = v.deck.deck, page = v.deck.page; if (!action.startsWith("deck-page-delete")) v.confirmDelete = false;
      switch (action) {
        case "deck-key": v.key = Number(d.key); v.draft = { ...(key()?.action ?? { do: "none" }) } as Draft; draw(); break;
        case "deck-try": { if (v.key === null) break; const wrong = await bridge.press(v.deck.id, v.key); if (wrong) problem(wrong); break; }
        case "deck-clear": v.draft = { do: "none" }; await saveKey(null); break;
        case "deck-sign": { const k = key(); if (k) await saveKey({ ...k, icon: d.sign || null, picture: null }); break; }
        case "deck-picture-clear": { const k = key(); if (k) await saveKey({ ...k, picture: null }); break; }
        case "deck-choose": { const what = v.draft.do === "sound" ? "sound" : "open", path = await bridge.choose(what); if (!path || view !== v) break; await act(what === "sound" ? { do: "sound", volume: 80, ...(v.draft.do === "sound" ? { volume: v.draft.volume } : {}), file: path } : { do: "open", target: path }); break; }
        case "deck-page": await bridge.show(v.deck.id, Number(d.page)); break;
        case "deck-page-add": { const next = addPage(deck, ""); await save(next); await bridge.show(v.deck.id, next.pages.length - 1); break; }
        case "deck-page-delete": v.confirmDelete = true; draw(); break;
        case "deck-page-delete-no": v.confirmDelete = false; draw(); break;
        case "deck-page-delete-yes": v.confirmDelete = false; v.key = null; await save(removePage(deck, page)); break;
        case "deck-obs-connect": await bridge.setObs({}); await load(); if (obs.connected) await lists(); else if (obs.error) problem(obs.error); break;
      }
      return true;
    },
    async change(edit: string, el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): Promise<boolean> {
      const v = view; if (!edit.startsWith("deck-")) return false; if (!v || !bridge) return true; const deck = v.deck.deck, k = key(), text = el.value, n = Number(text || NaN), draft = v.draft;
      switch (edit) {
        case "deck-on": await save({ ...deck, on: (el as HTMLInputElement).checked }); break;
        case "deck-brightness": if (n >= 0 && n <= 100) await save({ ...deck, brightness: n }); else problem("Type a number from 0 to 100."); break;
        case "deck-page-name": if (text.trim()) await save({ ...deck, pages: deck.pages.map((p, i) => (i === v.deck.page ? { ...p, name: text.trim().slice(0, 30) } : p)) }); break;
        case "deck-do": await act({ ...START[text as DeckAction["do"]] }); if (text === "obs" && !v.lists) void lists(); break;
        case "deck-target": { const target = /^www\./i.test(text.trim()) ? `https://${text.trim()}` : text.trim(); if (actionFrom({ do: "open", target }).do === "none") { problem("Type a website such as https://example.com, or choose a program."); break; } await act({ do: "open", target }); break; }
        case "deck-keys": if (!hotkey(text)) { problem(`That is no hotkey the hub knows. ${HOTKEY_HELP}`); break; } await act({ do: "keys", keys: text }); break;
        case "deck-text": await act({ do: "text", text }); break;
        case "deck-media": await act({ do: "media", key: text as MediaKey }); break;
        case "deck-volume": if (draft.do === "sound") await act({ ...draft, volume: n }); break;
        case "deck-to": await act({ do: "page", to: text === "next" || text === "previous" ? text : n }); break;
        case "deck-by": await act({ do: "brightness", by: n }); break;
        case "deck-obs": await act({ do: "obs", what: text as ObsWhat, name: "" }); if (!v.lists) await lists(); break;
        case "deck-obs-name": if (draft.do === "obs") await act({ ...draft, name: text }); break;
        case "deck-obs-port": if (Number.isInteger(n) && n > 0 && n < 65536) await bridge.setObs({ port: n }); else problem("The port is a number such as 4455."); break;
        case "deck-obs-password": await bridge.setObs({ password: text }); await load(); if (obs.connected) { say("Connected to OBS."); await lists(); } else if (obs.error) problem(obs.error); break;
        case "deck-title": if (k) await saveKey({ ...k, title: text.slice(0, 40) }); break;
        case "deck-color": if (k) await saveKey({ ...k, color: text }); break;
        case "deck-picture": { const picture = await readPicture((el as HTMLInputElement).files?.[0]).catch(() => null), now = key(); if (picture && now) await saveKey({ ...now, picture }); else if (!picture) problem("That picture can't be opened."); break; }
      }
      return true;
    },
  };
}
export type DeckScreen = ReturnType<typeof createDeckScreen>;
