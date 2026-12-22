// What a Stream Deck does in the hub: pages of keys, each with a picture and an action. Used by the page, which edits it,
// and by the program, which keeps it and carries it out. Everything read from a file or sent by the page goes through
// deckFrom, so nothing else can ever be carried out.
export type MediaKey = "play" | "next" | "previous" | "stop" | "louder" | "quieter" | "mute";
export type ObsWhat = "scene" | "record" | "stream" | "replay" | "mute";
export type DeckAction =
  | { do: "none" } | { do: "open"; target: string } | { do: "keys"; keys: string } | { do: "text"; text: string } | { do: "media"; key: MediaKey }
  | { do: "mic" } | { do: "filters" } | { do: "sound"; file: string; volume: number } | { do: "page"; to: number | "next" | "previous" } | { do: "brightness"; by: number }
  | { do: "obs"; what: ObsWhat; name: string };
export interface DeckKey { title: string; color: string; /** One of the hub's own signs. */ icon: string | null; /** A picture of the user's, as a data address. */ picture: string | null; /** The finished picture of the key, drawn by the page. */ art: string | null; /** The same for when what the key switches is on. */ lit: string | null; action: DeckAction }
export interface DeckPage { name: string; keys: Record<number, DeckKey> }
export interface Deck { /** The hub drives it. Off until asked for, because Elgato's program and the hub can't both. */ on: boolean; brightness: number; pages: DeckPage[] }

export const KEY_COLOR = "#2a2d33", EMPTY_DECK: Deck = { on: false, brightness: 70, pages: [{ name: "Page 1", keys: {} }] };
export const MEDIA: [MediaKey, string][] = [["play", "Play or pause"], ["next", "Next track"], ["previous", "Previous track"], ["stop", "Stop"], ["louder", "Volume up"], ["quieter", "Volume down"], ["mute", "Mute the sound"]];
export const OBS: [ObsWhat, string][] = [["scene", "Switch to a scene"], ["record", "Start or stop recording"], ["stream", "Start or stop streaming"], ["replay", "Save the replay"], ["mute", "Mute a source"]];
const PAGES_MAX = 20, KEYS_MAX = 64, PICTURE_MAX = 200_000;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const words = (v: unknown, max: number): string | null => (typeof v === "string" && v.trim() ? v.slice(0, max) : null);
const between = (v: unknown, lo: number, hi: number, or: number) => (typeof v === "number" && Number.isFinite(v) ? Math.round(Math.min(hi, Math.max(lo, v))) : or);

// ---- hotkeys, by Windows' virtual key codes
const MODIFIERS: [string, number, RegExp][] = [["Ctrl", 0x11, /^(ctrl|control|strg)$/i], ["Shift", 0x10, /^(shift|umschalt)$/i], ["Alt", 0x12, /^alt$/i], ["Win", 0x5b, /^(win|windows|super|meta)$/i]];
const NAMED: Record<string, number> = { Enter: 0x0d, Tab: 0x09, Space: 0x20, Escape: 0x1b, Backspace: 0x08, Delete: 0x2e, Insert: 0x2d, Home: 0x24, End: 0x23, PageUp: 0x21, PageDown: 0x22, Up: 0x26, Down: 0x28, Left: 0x25, Right: 0x27, Plus: 0xbb, Minus: 0xbd, Comma: 0xbc, Period: 0xbe, Pause: 0x13, PrintScreen: 0x2c, CapsLock: 0x14 };
const ALSO: Record<string, string> = { esc: "Escape", del: "Delete", ins: "Insert", return: "Enter", pgup: "PageUp", pgdn: "PageDown", print: "PrintScreen" };
export const HOTKEY_HELP = "Such as Ctrl+Shift+M, Alt+F4, Win+PageUp or F13.";
function keyCode(name: string): [string, number] | null {
  if (/^[a-z0-9]$/i.test(name)) return [name.toUpperCase(), name.toUpperCase().charCodeAt(0)];
  const f = /^f(\d{1,2})$/i.exec(name); if (f && Number(f[1]) >= 1 && Number(f[1]) <= 24) return [`F${Number(f[1])}`, 0x6f + Number(f[1])];
  const n = /^num([0-9])$/i.exec(name); if (n) return [`Num${n[1]}`, 0x60 + Number(n[1])];
  const said = ALSO[name.toLowerCase()] ?? Object.keys(NAMED).find((k) => k.toLowerCase() === name.toLowerCase()); return said ? [said, NAMED[said]] : null;
}
/** "shift + ctrl + m" to one spelling and the keys to press, modifiers first. null when it isn't a whole hotkey. */
export function hotkey(text: string): { text: string; codes: number[] } | null {
  const parts = text.split("+").map((p) => p.trim()); if (!parts.length || parts.some((p) => !p)) return null;
  const held = parts.slice(0, -1).map((p) => MODIFIERS.findIndex(([, , is]) => is.test(p))), last = keyCode(parts.at(-1)!);
  if (!last || held.includes(-1) || new Set(held).size !== held.length) return null; held.sort((a, b) => a - b);
  return { text: [...held.map((i) => MODIFIERS[i][0]), last[0]].join("+"), codes: [...held.map((i) => MODIFIERS[i][1]), last[1]] };
}

// ---- actions
/** Programs, files and folders on this PC, websites, and the addresses game stores and chat programs start with. */
const OPENS = /^(?:[a-z]:[\\/](?![\\/])|https?:\/\/[^\s/]|(?:steam|com\.epicgames\.launcher|battlenet|discord|spotify|obsidian):)/i;
export function actionFrom(v: unknown): DeckAction {
  const none = { do: "none" } as const; if (!isObject(v)) return none;
  switch (v.do) {
    case "open": { const target = words(v.target, 1000)?.trim(); return target && OPENS.test(target) && !/[\u0000-\u001f"<>|]/.test(target) ? { do: "open", target } : none; }
    case "keys": { const h = typeof v.keys === "string" ? hotkey(v.keys) : null; return h ? { do: "keys", keys: h.text } : none; }
    case "text": { const text = words(v.text, 500); return text ? { do: "text", text } : none; }
    case "media": return MEDIA.some(([k]) => k === v.key) ? { do: "media", key: v.key as MediaKey } : none;
    case "mic": case "filters": return { do: v.do };
    case "sound": { const file = words(v.file, 1000); return file && /^[a-z]:[\\/]/i.test(file) ? { do: "sound", file, volume: between(v.volume, 0, 100, 100) } : none; }
    case "page": return v.to === "next" || v.to === "previous" || (Number.isInteger(v.to) && (v.to as number) >= 0 && (v.to as number) < PAGES_MAX) ? { do: "page", to: v.to as number } : none;
    case "brightness": return typeof v.by === "number" && v.by ? { do: "brightness", by: between(v.by, -100, 100, 10) } : none;
    case "obs": { const name = words(v.name, 200) ?? ""; return OBS.some(([k]) => k === v.what) && (name || (v.what !== "scene" && v.what !== "mute")) ? { do: "obs", what: v.what as ObsWhat, name } : none; }
  }
  return none;
}
const fileName = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;
export function sayAction(a: DeckAction, pages: readonly string[]): string {
  switch (a.do) {
    case "none": return "Does nothing yet"; case "open": return /^[a-z]:[\\/]/i.test(a.target) ? `Opens ${fileName(a.target)}` : `Opens ${a.target}`;
    case "keys": return `Presses ${a.keys}`; case "text": return "Types a text"; case "media": return MEDIA.find(([k]) => k === a.key)![1]; case "mic": return "Mutes the microphone, or opens it again"; case "filters": return "Voice filters on or off";
    case "sound": return `Plays ${fileName(a.file)}`; case "page": return a.to === "next" ? "Next page" : a.to === "previous" ? "Previous page" : `Goes to page “${pages[a.to] ?? "?"}”`; case "brightness": return a.by > 0 ? "Deck brighter" : "Deck darker";
    case "obs": return `OBS: ${a.what === "scene" ? `scene “${a.name}”` : a.what === "mute" ? `mute “${a.name}”` : a.what === "record" ? "recording" : a.what === "stream" ? "streaming" : "save the replay"}`;
  }
}

// ---- pages and keys
const pictureFrom = (v: unknown) => (typeof v === "string" && v.length <= PICTURE_MAX && /^data:image\/(png|jpeg);base64,[a-z0-9+/=]+$/i.test(v) ? v : null);
function keyFrom(v: unknown): DeckKey | null {
  if (!isObject(v) || typeof v.title !== "string") return null;
  return { title: v.title.slice(0, 40), color: typeof v.color === "string" && /^#[0-9a-f]{6}$/i.test(v.color) ? v.color : KEY_COLOR, icon: typeof v.icon === "string" && /^[a-z-]{1,20}$/.test(v.icon) ? v.icon : null,
    picture: pictureFrom(v.picture), art: pictureFrom(v.art), lit: pictureFrom(v.lit), action: actionFrom(v.action) };
}
export function deckFrom(v: unknown): Deck {
  if (!isObject(v)) return structuredClone(EMPTY_DECK);
  const pages = (Array.isArray(v.pages) ? v.pages : []).filter(isObject).slice(0, PAGES_MAX).map((p, i): DeckPage => ({
    name: words(p.name, 30) ?? `Page ${i + 1}`,
    keys: Object.fromEntries(Object.entries(isObject(p.keys) ? p.keys : {}).flatMap(([n, k]) => { const at = Number(n), key = keyFrom(k); return /^\d+$/.test(n) && at < KEYS_MAX && key ? [[at, key]] : []; })),
  }));
  return { on: v.on === true, brightness: between(v.brightness, 0, 100, EMPTY_DECK.brightness), pages: pages.length ? pages : structuredClone(EMPTY_DECK.pages) };
}
export const keyAt = (d: Deck, page: number, key: number): DeckKey | null => d.pages[page]?.keys[key] ?? null;
export const setKey = (d: Deck, page: number, key: number, value: DeckKey | null): Deck => ({ ...d, pages: d.pages.map((p, i) => { if (i !== page) return p; const { [key]: _old, ...rest } = p.keys; return { ...p, keys: value ? { ...rest, [key]: value } : rest }; }) });
export const addPage = (d: Deck, name: string): Deck => (d.pages.length >= PAGES_MAX ? d : { ...d, pages: [...d.pages, { name: name.trim().slice(0, 30) || `Page ${d.pages.length + 1}`, keys: {} }] });
export function removePage(d: Deck, page: number): Deck {
  if (d.pages.length < 2) return d;
  const led = (a: DeckAction): DeckAction => (a.do !== "page" || typeof a.to !== "number" ? a : a.to === page ? { do: "none" } : a.to > page ? { do: "page", to: a.to - 1 } : a);
  return { ...d, pages: d.pages.filter((_, i) => i !== page).map((p) => ({ ...p, keys: Object.fromEntries(Object.entries(p.keys).map(([n, k]) => [n, { ...k, action: led(k.action) }])) })) };
}
export const movedPage = (now: number, to: number | "next" | "previous", count: number): number => (to === "next" ? (now + 1) % count : to === "previous" ? (now + count - 1) % count : to < count ? to : now);
