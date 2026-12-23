// The program's own settings, kept in a small file next to its other data. "Start with Windows" is not in it:
// Windows keeps that one, so the hub asks Windows instead of remembering an answer that may be out of date.
import { filtersFrom, OFF, type Filters } from "../src/sound/chain.ts";

export interface Bounds { x: number; y: number; width: number; height: number }
/** One end of a sound device, by the names Windows shows; its id changes with the USB port. */
export interface SoundEnd { part: string; device: string }
/** The voice filters, the microphone they work on and where the result goes. */
export interface SoundSettings { filters: Filters; mic: SoundEnd | null; out: SoundEnd | null }
export interface AppSettings {
  /** Closing the window leaves the hub in the tray. */
  closeToTray: boolean;
  /** When Windows starts the hub, it starts without a window. */
  startHidden: boolean;
  /** The theme's ground color, so a new window doesn't flash in another one. */
  ground: string;
  /** Looks once a day whether a new version is out. Off unless asked for: the hub otherwise never goes to GitHub by itself. */
  tellUpdates: boolean;
  noticed: { at: number; version: string } | null;
  /** Where the window was. */
  bounds: Bounds | null;
  /** It filled the screen. */
  maximized: boolean;
  /** Everything chosen about how the hub looks. The page checks each choice (src/ui/look.ts); null until it saved some. */
  look: Record<string, unknown> | null;
  sound: SoundSettings;
  /** Settings of webcams, by the camera's name: many cameras forget them without power. */
  cameras: Record<string, Record<string, number | string>>;
}
export const DEFAULTS: AppSettings = { closeToTray: false, startHidden: false, tellUpdates: false, noticed: null, ground: "#18191b", bounds: null, maximized: false, look: null, sound: { filters: OFF, mic: null, out: null }, cameras: {} };
/** The page can't fill the disk with it. */
const LOOK_MAX = 16_000, CAMERAS_MAX = 40;
/** Windows passes this along when it starts the hub, so a start by hand always opens the window. */
export const STARTUP_ARG = "--startup";

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isBounds = (v: unknown): v is Bounds => isObject(v) && ["x", "y", "width", "height"].every((k) => Number.isInteger(v[k])) && (v.width as number) > 0 && (v.height as number) > 0;

const endFrom = (v: unknown): SoundEnd | null => (isObject(v) && [v.part, v.device].every((t) => typeof t === "string" && t.length > 0 && t.length < 300) ? { part: v.part as string, device: v.device as string } : null);

const cameraFrom = (v: unknown) => (isObject(v) ? Object.fromEntries(Object.entries(v).filter(([k, x]) => k.length < 40 && ((typeof x === "number" && Number.isFinite(x)) || (typeof x === "string" && x.length < 40))).slice(0, 40)) as Record<string, number | string> : null);
/** One camera at a time; the ones that were not changed for longest go first. */
function withCamera(all: AppSettings["cameras"], name: unknown, values: unknown): AppSettings["cameras"] {
  if (typeof name !== "string" || !name || name.length > 200 || name === "__proto__") return all;
  const rest = Object.entries(all).filter(([k]) => k !== name), one = cameraFrom(values);
  return Object.fromEntries([...rest, ...(one ? [[name, one] as const] : [])].slice(-CAMERAS_MAX));
}

/** Takes over what is known and valid, and nothing else. */
export function merge(now: AppSettings, change: unknown): AppSettings {
  const next = { ...now };
  if (!isObject(change)) return next;
  if (typeof change.closeToTray === "boolean") next.closeToTray = change.closeToTray;
  if (typeof change.startHidden === "boolean") next.startHidden = change.startHidden;
  if (typeof change.tellUpdates === "boolean") next.tellUpdates = change.tellUpdates;
  if (isObject(change.noticed) && typeof change.noticed.at === "number" && typeof change.noticed.version === "string" && /^[0-9.]{5,20}$/.test(change.noticed.version)) next.noticed = { at: change.noticed.at, version: change.noticed.version };
  if (typeof change.maximized === "boolean") next.maximized = change.maximized;
  if (typeof change.ground === "string" && /^#[0-9a-f]{6}$/.test(change.ground)) next.ground = change.ground;
  if (isBounds(change.bounds)) { const { x, y, width, height } = change.bounds; next.bounds = { x, y, width, height }; }
  if (isObject(change.look) && JSON.stringify(change.look).length <= LOOK_MAX) next.look = JSON.parse(JSON.stringify(change.look));
  if (isObject(change.sound)) next.sound = { filters: filtersFrom(change.sound.filters), mic: endFrom(change.sound.mic), out: endFrom(change.sound.out) };
  if (isObject(change.cameras)) next.cameras = Object.entries(change.cameras).reduce((all, [name, values]) => withCamera(all, name, values), {} as AppSettings["cameras"]);
  if (isObject(change.camera)) next.cameras = withCamera(next.cameras, change.camera.name, change.camera.values);
  return next;
}
export function parse(text: string | null): AppSettings {
  try { return merge(DEFAULTS, JSON.parse(text ?? "null")); } catch { return { ...DEFAULTS }; }
}

export const startsHidden = (argv: readonly string[], s: AppSettings) => s.startHidden && argv.includes(STARTUP_ARG);
/** After the last window closed. */
export const keepsRunning = (s: AppSettings, quitting: boolean) => s.closeToTray && !quitting;
/** Can the window be grabbed there? Screens get unplugged. */
export function fits(b: Bounds, screens: readonly Bounds[]): boolean {
  const mid = b.x + b.width / 2;
  return screens.some((s) => mid >= s.x && mid < s.x + s.width && b.y >= s.y - 8 && b.y < s.y + s.height - 60);
}
