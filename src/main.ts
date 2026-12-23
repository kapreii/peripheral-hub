import { WootingHidClient } from "@openmouse/keyboard-protocol/drivers/wooting/hid";
import { decodeWootingRgbCore } from "@openmouse/keyboard-protocol/wooting";
import { DiagLog, instrumentHid } from "./core/diagnostics.ts";
import { detect } from "./core/detect.ts";
import { JobQueue } from "./core/job-queue.ts";
import { actuationProblem, profileProblem, sensitivityProblem } from "./core/settings.ts";
import pkg from "../package.json";
import { listDevices, type AnyDevice, type RawHid } from "./core/all-devices.ts";
import { identify } from "./core/catalog.ts";
import { applyGeneric, bestInterface, genericKeyboard, genericMouse, type GenericClient } from "./core/generic.ts";
import { shortcutFromEvent } from "./core/usb-keys.ts";
import type { LatestFirmware } from "./core/firmware-source.ts";
import type { PhotoRequest } from "./core/photos.ts";
import type { BackupContents } from "../electron/backup.ts";
import type { SavedProfile } from "../electron/profile-library.ts";
import type { UpdateView } from "../electron/updater.ts";
import type { Photo, PhotoQuery } from "../electron/photo-service.ts";
import { LycanClient } from "./drivers/lycan/client.ts";
import { reachLycan } from "./drivers/lycan/reach.ts";
import { createCameraScreen, type CameraBridge } from "./gear/camera-screen.ts";
import { paintKey, smallPicture } from "./gear/deck-picture.ts";
import { createDeckScreen, type DecksBridge } from "./gear/deck-screen.ts";
import { controllersFrom } from "./gear/controllers.ts";
import { createPadScreen } from "./gear/pad-screen.ts";
import { createSoundScreen, type FiltersBridge, type SoundBridge } from "./gear/sound-screen.ts";
import { REPORT_ID as LYCAN_REPORT, type LycanEdit } from "./drivers/lycan/protocol.ts";
import { wootingStatusView } from "./drivers/wooting.ts";
import { brightnessRaw, keyboardData, lightPercent } from "./drivers/wooting/keyboard-data.ts";
import { RemapService } from "./drivers/wooting/remap.ts";
import { hubIo, keymapTransport } from "./drivers/wooting/transport.ts";
import { CMD, importProfile, validBackup, WootingOps, type GlobalSettings, type ProfileBackup } from "./drivers/wooting/ops.ts";
import { WOOTING_60HE_LAYOUT } from "./drivers/wooting/layout.ts";
import { analogSource, matrixForCode } from "./live/analog.ts";
import { LiveKeys } from "./live/live-keys.ts";
import { Painter } from "./live/painter.ts";
import { LiveStream } from "./live/stream.ts";
import { editFromControl } from "./ui/controls.ts";
import { akcRequest, dragSelection, hexToRgb565, pointsBetween, QUICK_SELECTIONS, rapidEdit, restoreCode, toggleSelection, type Point } from "./ui/keyboard-actions.ts";
import { preparePhoto } from "./ui/cutout.ts";
import { fitPhotos, forgetPhoto } from "./ui/fit.ts";
import { compareVersions } from "./core/firmware.ts";
import { DEFAULT_KEYBOARD_UI, lightLimit, SELECTING_TABS, type AkcKind, type KbTab, type KeyboardUi } from "./ui/keyboard-view.ts";
import { capture, PendingEdits, restore } from "./ui/preserve.ts";
import type { AppView } from "./ui/settings-view.ts";
import { syncPair } from "./ui/sync.ts";
import { applyLook, themeVars, type Custom } from "./ui/themes.ts";
import { lookFrom, TEXT_MAX, TEXT_MIN, type Look } from "./ui/look.ts";
import { fadeFor } from "./ui/transition.ts";
import { DEFAULT_MOUSE_UI, patchBattery, render, type HubModel, type OtherView } from "./ui/view.ts";

const root = document.getElementById("app")!;
const model: HubModel = { webhid: "hid" in navigator, view: "home", keyboard: null, mouse: null, message: null, scanning: true, app: null, version: pkg.version };
let keyboardClient: WootingHidClient | null = null;
let keyboardHandle: HIDDevice | null = null;
let mouseClient: LycanClient | null = null;
let mouseHandle: HIDDevice | null = null;
/** One client per interface, for good: two on the same one would take each other's replies. */
const lycans = new WeakMap<HIDDevice, LycanClient>();
function lycanFor(device: HIDDevice): LycanClient {
  let client = lycans.get(device);
  if (!client) { instrumentHid(device, diag, (id) => id === LYCAN_REPORT); lycans.set(device, client = new LycanClient(device)); }
  return client;
}
let latestFirmware: LatestFirmware | null = null;
const kbUi: KeyboardUi = { ...DEFAULT_KEYBOARD_UI };
/** The keyboard opens on the tab it was closed on. */
const isTab = (t: string | null): t is KbTab => ["actuation", "rapid", "remap", "advanced", "rgb", "profiles", "gamepad"].includes(t ?? "");
const ALL_MATRIX = WOOTING_60HE_LAYOUT.flat().map((k) => k.matrix);
const diag = new DiagLog();
let keyboardOps: WootingOps | null = null;

/** Provided by the desktop app's preload script (electron/preload.cjs). */
declare global {
  interface Window {
    hub?: {
      /** Keyboard profiles kept in the hub. */
      profiles?: { list(): Promise<SavedProfile[]>; get(id: string): Promise<unknown>; save(profile: unknown, over?: string): Promise<SavedProfile[]>; remove(id: string): Promise<SavedProfile[]>; /** A safety copy, before something replaces it. */ keep?(profile: unknown, why: string): Promise<SavedProfile[]> };
      /** Everything set up in the hub, in one file. null: the user picked none. */
      backup?: { save(): Promise<{ file: string } | { error: string } | null>; open(): Promise<BackupContents | { error: string } | null>; apply(): Promise<string | null> };
      /** A newer version than this one, for who switched the notice on. */
      updateNotice?(): Promise<string | null>;
      /** Windows' sound devices, and the voice filters. */
      sound?: SoundBridge; filters?: FiltersBridge;
      /** Camera settings kept in the hub. */
      cameras?: CameraBridge;
      decks?: DecksBridge;
      /** What the program's settings file holds about the look; read before the page starts. */
      look?: unknown;
      latestWootingFirmware(): Promise<LatestFirmware>;
      /** Every HID interface Windows knows, any brand. */
      listDevices?(): Promise<RawHid[]>;
      onDevicesChanged?(run: () => void): void;
      /** How long nobody has touched the mouse or keyboard. */
      idleSeconds?(): Promise<number>;
      /** A device's product photo, fetched by the desktop app from its maker's website and kept on disk. */
      photo?(q: PhotoQuery): Promise<Photo | null>;
      setPhoto?(q: PhotoRequest, data: string | null): Promise<boolean>;
      /** Starting, closing and the tray. Saving answers with what is true afterwards. */
      settings?(): Promise<AppView>;
      saveSettings?(change: Partial<AppView> & { ground?: string; look?: Look }): Promise<AppView>;
      checkUpdate?(): Promise<UpdateView>;
      /** Answers with what went wrong, or null when the installer runs and the hub is about to close. */
      installUpdate?(): Promise<string | null>;
      /** What the program itself noted when something went wrong in it. */
      journal?(): Promise<string[]>;
      onUpdateProgress?(run: (percent: number) => void): void;
      /** The window is about to go away: `run` finishes what is still being saved. */
      onFinish?(run: () => Promise<void>): void;
    };
  }
}

// Reads and writes run one at a time per device; screens stay usable meanwhile.
const keyboardQueue = new JobQueue();
const mouseQueue = new JobQueue();
const pendingKeyboard = new PendingEdits();
const pendingMouse = new PendingEdits();
const selectionKey = () => kbUi.selection.join(",");

// What the hands do right now. Shown, never stored, and only while the hub's window is in front.
const actuationOf = (matrix: number) => model.keyboard?.data?.actuation[matrix] ?? model.keyboard?.data?.baseActuationMm ?? 2;
const live = new LiveKeys(actuationOf);
const painter = new Painter(root, live, actuationOf);
const stream = new LiveStream((keys) => { if (document.hasFocus()) { live.frame(keys); painter.wake(); } }, () => live.streamLost());
/** Opens the key stream when the present screen shows keys, and closes it when it doesn't or nobody can see it. */
async function followKeys() {
  const source = painter.watchesKeys && !document.hidden && keyboardHandle ? analogSource(await navigator.hid.getDevices(), keyboardHandle) : null;
  try { await stream.show(source, keyboardHandle); } catch (e) { diag.add("error", `live travel: ${(e as Error).message}`); }
}

const mouseUi = { ...DEFAULT_MOUSE_UI };

/** Adds or removes a listener; asking twice changes nothing. */
function listen<T extends Event>(on: EventTarget, type: string, run: (e: T) => void, yes: boolean, options: AddEventListenerOptions = {}) {
  if (yes) on.addEventListener(type, run as EventListener, options); else on.removeEventListener(type, run as EventListener, options);
}
/**
 * Mouse movement is only listened to on screens that show the mouse. An 8000 Hz mouse sends up to 8000 raw
 * movements a second, and each would wake the hub just to find there is nothing to draw.
 */
const onPointer = (e: PointerEvent) => painter.pointer(e), onRaw = (e: PointerEvent) => painter.raw(e), onWheel = (e: WheelEvent) => painter.wheel(e);
function followPointer(yes: boolean) {
  for (const type of ["pointerdown", "pointerup", "pointermove"]) listen(window, type, onPointer, yes, { capture: true });
  listen(window, "pointerrawupdate", onRaw, painter.watchesReports);
  listen(window, "wheel", onWheel, yes, { passive: true });
}

let drawnView: string | null = null, drawnHtml = "";
interface Slide { from: Keyframe; to: Keyframe; now: Animation }
/** What was last set sliding, by selector: the bar on the left and the page beside it. */
const slides = new Map<string, Slide>();
const sounds = createSoundScreen({ sound: window.hub?.sound, filters: window.hub?.filters, root, draw: () => draw(), say: (t) => say(t), problem: (t) => problem(t), isOpen: () => model.view === "sound", log: (t) => diag.add("error", t) });
const hooks = { root, draw: () => draw(), say: (t: string) => say(t), problem: (t: string) => problem(t), log: (t: string) => diag.add("error", t) };
const cams = createCameraScreen({ ...hooks, media: navigator.mediaDevices, bridge: window.hub?.cameras });
const decks = createDeckScreen({ ...hooks, bridge: window.hub?.decks, paint: async (k, lit) => { await document.fonts.ready; return paintKey(k, lit); }, readPicture: smallPicture });
const pads = createPadScreen({ ...hooks, pads: () => navigator.getGamepads?.() ?? [], hid: navigator.hid });
/** The mouse button is down: replacing the page now would drop the drag or swallow the click, so drawing waits. */
let pointerHeld = false;
let drawWaiting = false;
/**
 * A field was just finished with Tab or Enter. The browser moves the focus only after this event, and it can't find the
 * next field from one that is gone, so the page is drawn a moment later.
 */
let leaving = false;
root.addEventListener("change", () => { leaving = true; setTimeout(() => { leaving = false; if (drawWaiting && !pointerHeld) draw(); }); }, true);
const html = () => render({ ...model, fade: drawnView !== null && fadeFor(drawnView, model.view) });
function draw() {
  if (pointerHeld || leaving) { drawWaiting = true; return; }
  drawWaiting = false;
  if (model.keyboard) model.keyboard.ui = kbUi;
  model.mouseUi = mouseUi;
  model.gear = sounds.gear; model.headsets = sounds.headset; model.sound = sounds.view;
  model.cameras = cams.cameras; model.camera = cams.view; model.pads = pads.controllers; model.pad = pads.view; model.decks = decks.decks; model.deck = decks.view;
  const sameView = drawnView === model.view, next = html();
  if (sameView && model.view === "home" && next === drawnHtml) return; // nothing to fill in there, so nothing can differ
  drawnHtml = next;
  const kept = capture(root);
  root.innerHTML = next;
  if (sameView) restore(root, kept);
  slides.forEach(slideOn);
  pendingKeyboard.apply(root, selectionKey());
  pendingMouse.apply(root, "");
  root.classList.toggle("digital", !live.analog);
  fitPhotos(root);
  cams.attach();
  painter.attach();
  followPointer(painter.watchesPointer);
  if (!sameView) void followKeys();
  if (drawnView === "sound" && !sameView) sounds.close(); // the microphone is let go of as soon as its screen closes
  if (drawnView === "camera" && !sameView) cams.close();
  if (drawnView === "pad" && !sameView) pads.close();
  if (drawnView === "deck" && !sameView) decks.close();
  drawnView = model.view;
}

/** Counts the choices of a page. A device that is slow to open must not bring its page back when the user has gone elsewhere. */
let visit = 0;
/** Shows a device's page at once; what takes longer fills in there. `ready` resolves when there is something to show. */
async function goTo(view: HubModel["view"], ready: Promise<unknown>) {
  const mine = ++visit;
  await ready;
  if (mine !== visit) return;
  model.view = view; draw();
}

let messageTimer: ReturnType<typeof setTimeout> | undefined;
let messageAt = 0;
function setMessage(text: string | null, kind: "ok" | "error" = "ok", fadeAfterMs?: number) {
  clearTimeout(messageTimer);
  model.message = text === null ? null : { text, kind };
  messageAt = Date.now();
  if (fadeAfterMs) messageTimer = setTimeout(() => { model.message = null; root.querySelector(".toast")?.remove(); }, fadeAfterMs);
}
/** A finished result. Successes clear themselves; problems stay until the next action. */
function say(text: string, kind: "ok" | "error" = "ok") {
  setMessage(text, kind, kind === "ok" ? 4000 : undefined);
  draw();
}
const problem = (text: string) => say(text, "error");

/** Progress, shown without redrawing the page. */
function note(text: string, fadeAfterMs?: number) {
  setMessage(text, "ok", fadeAfterMs);
  root.querySelector(".toast")?.remove();
  const toast = document.createElement("p");
  toast.className = "toast";
  toast.setAttribute("role", "status");
  toast.textContent = text;
  root.append(toast);
}

function mostUsed(rows: number[][]): number {
  const count = new Map<number, number>();
  for (const k of ALL_MATRIX) { const c = rows[k >> 5]?.[k & 31] ?? 0; count.set(c, (count.get(c) ?? 0) + 1); }
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
}

/** Reads everything the keyboard section shows, on a fresh connection (the driver caches replies per connection). */
async function readKeyboard(handle: HIDDevice) {
  if (keyboardClient) await keyboardClient.close().catch(() => {});
  instrumentHid(handle, diag);
  const client = new WootingHidClient(handle);
  keyboardClient = client;
  await client.open();
  const status = await client.readStatus();
  diag.add("note", `firmware ${status.firmwareVersion ?? "?"}, active profile ${status.activeProfile ?? "?"} of ${status.profileCount ?? "?"}`);
  const ops = status.activeProfile === null ? null : new WootingOps(hubIo(client as never), status.activeProfile);
  keyboardOps = ops;
  const quiet = async <T>(what: string, run: () => Promise<T>) => {
    try { return await run(); } catch (e) { diag.add("error", `${what}: ${(e as Error).message}`); return null; }
  };
  const perKeyActuation = ops ? await quiet("actuation", () => ops.readActuation()) : null;
  const perKeyRapid = ops ? await quiet("rapid trigger", () => ops.readRapid()) : null;
  const akc = ops ? await quiet("advanced keys", () => ops.readAkc()) : null;
  const rgbCore = ops ? await quiet("rgb", async () => decodeWootingRgbCore(await ops.reply(CMD.rgbCore), { multiReport: true })) : null;
  const remap = new RemapService(keymapTransport(client as never, status.activeProfile ?? 0), { profileIndex: status.activeProfile ?? 0 });
  const colors = ops && rgbCore ? await quiet("key colors", () => ops.readColors()) : null;
  const global = ops ? await quiet("keyboard settings", () => ops.readGlobal()) : null;
  const slots = ops ? await quiet("profile count", () => ops.profileCount()) : null;
  const running = ops ? await quiet("running settings", () => ops.runningDiffers()) : null;
  const light = ops ? await quiet("light", () => ops.runningLight()) : null;
  if (running) diag.add("note", `the keyboard runs something else than its profile: ${JSON.stringify(running)}`);
  const layers = await quiet("key layers", () => remap.readLayers(4));
  const usable = ops && layers && layers[0] ? layers : null; // without a known profile there is nothing safe to write to
  return {
    status: { ...wootingStatusView(status), ...(slots ? { profileCount: slots } : {}) },
    data: keyboardData({
      status, perKeyActuation, perKeyRapid, akc: akc as never, rgbCore, rgbColor: colors && mostUsed(colors), colors, global, running, light, slots, layers: usable,
      layerNote: usable ? null : "The key layers could not be read from this keyboard.",
    }),
    remap,
  };
}
let remapService: RemapService | null = null;

async function reloadKeyboard() {
  if (!keyboardHandle || !model.keyboard) return;
  const fresh = await readKeyboard(keyboardHandle);
  model.keyboard.status = fresh.status;
  model.keyboard.data = fresh.data;
  remapService = fresh.remap;
}

async function loadFirmware() {
  try {
    if (!window.hub) throw new Error("firmware check runs in the desktop app");
    latestFirmware = await window.hub.latestWootingFirmware();
  } catch (e) {
    latestFirmware = { firmware: null, wootility: null, url: null, error: (e as Error).message };
  }
  if (model.keyboard) model.keyboard.latestFirmware = latestFirmware;
  draw();
}

// ---- how the hub looks: the theme and the photos. Remembered on this computer only.

const kept = (): unknown => {
  if (window.hub?.look) return window.hub.look; // the program's own file, next to its other settings
  try { return JSON.parse(localStorage.getItem("look") ?? "null"); } catch { return null; } // where it was before 0.11
};
const remembered: Look = lookFrom(kept());
/** Saved with the program's other settings, so an update or a crash can't lose it. */
function remember() {
  void window.hub?.saveSettings?.({ look: remembered, ground: themeVars(remembered.mat, remembered.custom)["--bg-top"] })?.catch(() => {});
  try { localStorage.setItem("look", JSON.stringify(remembered)); } catch { /* the file is what counts */ }
  showLook();
}
function showLook(look: Look = remembered) {
  model.look = look;
  applyLook(look);
  const html = document.documentElement;
  html.toggleAttribute("data-rail-closed", !look.rail);
  html.style.setProperty("--text-size", String(look.textSize / 100));
  html.toggleAttribute("data-bold", look.bold);
  html.toggleAttribute("data-calm", look.calm);
}
showLook();
if (isTab(remembered.tab)) kbUi.tab = remembered.tab;
model.photos = {};

// ---- the bar on the left

/** In a narrow window the bar lies over the page instead of beside it, and closes by itself after a choice. */
const railFloats = () => { const s = root.querySelector(".scrim"); return !!s && getComputedStyle(s).display !== "none"; }; // only a narrow window has one
const SLIDE = { duration: 280, easing: "cubic-bezier(.2, .8, .25, 1)" };
const still = () => remembered.calm;
function slide(sel: string, from: Keyframe, to: Keyframe) {
  const now = root.querySelector(sel)?.animate([from, to], SLIDE);
  if (now) slides.set(sel, { from, to, now });
}
/** Drawing the page anew replaces what is sliding, so the new one goes on from where the old one was. */
function slideOn({ from, to, now }: Slide, sel: string) {
  if (now.playState !== "running") { slides.delete(sel); return; }
  const at = now.currentTime;
  slide(sel, from, to);
  slides.get(sel)!.now.currentTime = at;
}
function toggleRail(open?: boolean) {
  const html = document.documentElement, bar = root.querySelector<HTMLElement>(".rail"), page = root.querySelector<HTMLElement>(".screen");
  if (!bar || !page) return;
  const floats = railFloats(), was = floats ? html.hasAttribute("data-drawer") : remembered.rail, next = open ?? !was;
  if (next === was) return;
  const wide = bar.offsetWidth || 0;
  if (floats) html.toggleAttribute("data-drawer", next);
  else { remembered.rail = next; remember(); fitPhotos(root); }
  root.querySelector(".burger")?.setAttribute("aria-expanded", String(next));
  if (still()) return;
  // The page takes its new place at once and slides there from the old one, so nothing is laid out on every frame.
  const w = wide || bar.offsetWidth;
  slide(".rail", { transform: next ? `translateX(${-w}px)` : "none", visibility: "visible" }, { transform: next ? "none" : `translateX(${-w}px)`, visibility: "visible" });
  if (floats) slide(".scrim", { opacity: next ? 0 : 1, visibility: "visible" }, { opacity: next ? 1 : 0, visibility: "visible" });
  else slide(".screen", { transform: `translateX(${next ? -w : w}px)` }, { transform: "none" });
}
const closeDrawer = () => {
  if (railFloats()) toggleRail(false);
  else document.documentElement.removeAttribute("data-drawer"); // the window has become wide since: there the bar is no drawer
};
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeDrawer(); });

/** What to look for, by "keyboard", "mouse" or another device's id. */
function photoRequest(id: string): PhotoRequest | null {
  if (id === "keyboard") return model.keyboard && { kind: "keyboard", brand: "Wooting", name: model.keyboard.name };
  if (id === "mouse") return model.mouse && !model.mouse.loading ? { kind: "mouse", brand: "G-Wolves", name: model.mouse.name } : null;
  const o = model.others?.find((d) => d.id === id);
  return o ? { kind: o.kind, brand: o.brand, name: o.name } : null;
}
/** What was last asked for each device, so nothing is fetched twice and a late answer can't replace a newer one. */
const photoAsked = new Map<string, string>();
async function loadPhoto(id: string, again = false) {
  const q = photoRequest(id);
  if (!q || !window.hub?.photo) return;
  const query: PhotoQuery = { ...q, color: remembered.colors[q.name] ?? (id === "mouse" ? "Black" : undefined) }, key = JSON.stringify(query);
  if (!remembered.photos || (!again && photoAsked.get(id) === key)) return;
  photoAsked.set(id, key);
  const found = await window.hub.photo(query).catch(() => null);
  const ready = found && await preparePhoto(found.src);
  if (photoAsked.get(id) !== key) { if (ready) URL.revokeObjectURL(ready.src); return; }
  const old = model.photos![id];
  if (!old && !ready) return;
  model.photos![id] = found && ready ? { ...ready, site: found.site, colors: found.colors, color: found.color, own: found.own } : undefined;
  draw();
  if (old) setTimeout(() => { forgetPhoto(old.src); URL.revokeObjectURL(old.src); }, 1000);
}
function loadPhotos() {
  for (const id of ["keyboard", "mouse", ...(model.others ?? []).map((o) => o.id)]) void loadPhoto(id);
}
function chooseOwnPhoto(id: string) {
  const input = document.createElement("input");
  input.type = "file"; input.accept = "image/png,image/jpeg,image/webp";
  input.addEventListener("change", async () => {
    const q = photoRequest(id), file = input.files?.[0];
    if (!q || !file) return;
    const url = URL.createObjectURL(file);
    try {
      const img = new Image(); img.src = url; await img.decode();
      const scale = Math.min(1, 3200 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.naturalWidth * scale)); c.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const g = c.getContext("2d")!;
      g.imageSmoothingQuality = "high"; g.drawImage(img, 0, 0, c.width, c.height);
      if (!await window.hub?.setPhoto?.(q, c.toDataURL("image/webp", 0.92))) throw 0;
      await loadPhoto(id, true);
    } catch { problem("The hub can't open that picture. Use a PNG, JPEG or WebP file."); }
    URL.revokeObjectURL(url);
  });
  input.click();
}

type Found = ReturnType<typeof detect>;

async function refreshKeyboard(found: Found["keyboard"]) {
  if (!found) {
    model.keyboard = null; keyboardClient = null; keyboardOps = null; keyboardHandle = null; remapService = null;
    await followKeys().catch(() => {});
    return draw();
  }
  const { identity, handle } = found;
  const name = `${identity.brand} ${identity.model}`;
  const known = keyboardHandle === handle && model.keyboard?.configurable ? model.keyboard : null; // re-reading: keep it on screen
  model.keyboard = known ?? { name, configurable: false, loading: true, error: null, status: null, latestFirmware, data: null, ui: kbUi };
  const kb = model.keyboard;
  draw();
  if (!identity.driver) kb.error = `The hub recognised the ${name}, but it can't change this board's settings yet (only ARM-based Wooting boards are writable).`;
  else if (!identity.layout) kb.error = `The hub recognised the ${name}, but it only knows the 60HE's key layout so far. Use Wootility for this board.`;
  else if (!handle) kb.error = "The keyboard's settings interface is not available. Unplug it and plug it back in.";
  else {
    try {
      keyboardHandle = handle;
      await reloadKeyboard();
      kb.configurable = true; kb.error = null;
      await followKeys();
    } catch (e) {
      diag.add("error", `keyboard: ${(e as Error).message}`);
      kb.configurable = false;
      kb.error = `Could not read the keyboard: ${(e as Error).message}`;
    }
  }
  kb.loading = false;
  draw();
  void loadPhoto("keyboard");
}

/** The mouse did not answer because it sleeps; moving it wakes it, so pointer movement tries again. */
let mouseAsleep = false;
function sleeps(yes: boolean) { mouseAsleep = yes; listen(window, "pointermove", wakeMouse, yes); }
async function refreshMouse(found: Found["mouse"]) {
  sleeps(false);
  if (!found) { model.mouse = null; mouseClient = null; mouseHandle = null; return draw(); }
  const { identity, handle, ways } = found;
  // Plugging in its cable makes the same mouse show up as another device, so what is known about it stays.
  const known = model.mouse?.configurable ? model.mouse : null;
  model.mouse = known ?? { name: `${identity.brand} ${identity.model}`, configurable: false, loading: true, error: null, state: null, battery: null };
  const mouse = model.mouse;
  draw();
  if (!handle) mouse.error = "The mouse's settings interface is not available. Unplug the receiver and plug it back in.";
  else {
    try {
      const reached = await reachLycan(ways, lycanFor);
      mouseClient = reached.client; mouseHandle = reached.device;
      const id = await mouseClient.identify();
      if (id.supported) {
        mouse.name = "G-Wolves Lycan 8K";
        mouse.state = await mouseClient.readState();
        mouse.battery = await mouseClient.readBattery().catch(() => null);
        mouse.configurable = true; mouse.error = null;
      } else { mouse.configurable = false; mouse.state = null; mouse.error = `This G-Wolves mouse reports model ${id.modelId}. The hub only changes settings on the Lycan 8K-3955 (model 06) for now.`; }
    } catch (e) {
      diag.add("error", `mouse: ${(e as Error).message}`);
      sleeps(true);
      if (!known) mouse.error = (e as Error).message;
    }
  }
  mouse.loading = false;
  draw();
  void loadPhoto("mouse");
}

let lastFound: Found = { keyboard: null, mouse: null, other: [] };
async function refresh() {
  if (!model.webhid) { model.scanning = false; return draw(); }
  lastFound = detect(await navigator.hid.getDevices());
  model.scanning = false;
  void refreshOthers();
  void sounds.refresh();
  void cams.refresh();
  // Separate queues: a sleeping mouse takes seconds to give up and must not hold back the keyboard.
  await Promise.all([
    keyboardQueue.add("refresh", () => refreshKeyboard(lastFound.keyboard)),
    mouseQueue.add("refresh", () => refreshMouse(lastFound.mouse)),
  ]);
}

// ---- keyboards and mice of other brands

let otherClient: GenericClient | null = null;
const otherQueue = new JobQueue();
async function refreshOthers() {
  const raw = await window.hub?.listDevices?.().catch(() => []) ?? [];
  pads.refresh(controllersFrom(raw));
  void decks.refresh(raw);
  const others = withNames(listDevices(raw).filter((d) => !identify(d.vendorId, d.productId))); // those have their own place on the desk
  if (JSON.stringify(others) === JSON.stringify(model.others ?? [])) return;
  model.others = others;
  if (model.view === "home") draw();
  loadPhotos();
}

/** Finds a driver for the device: first among those for its kind, then among the others. */
async function connectOther(device: AnyDevice): Promise<{ client: GenericClient; kind: "mouse" | "keyboard" } | null> {
  const all = await navigator.hid.getDevices();
  const kinds = device.kind === "mouse" ? ["mouse", "keyboard"] as const : ["keyboard", "mouse"] as const;
  for (const kind of kinds) {
    // Loaded only now: together these drivers are far larger than the hub itself.
    const drivers = kind === "mouse" ? await import("@openmouse/protocol/drivers") : await import("@openmouse/keyboard-protocol/drivers");
    const handle = bestInterface(all, device, (d) => drivers.clientSupportScore(d));
    const client = handle && drivers.createSupportedClient(handle);
    if (client) return { client: client as unknown as GenericClient, kind };
  }
  return null;
}
const within = <T>(ms: number, run: Promise<T>) => Promise.race([run, new Promise<never>((_, no) => setTimeout(() => no(new Error("It did not answer. If it is wireless, wake it up and open it again.")), ms))]);

/** Many devices only call themselves "USB Receiver". Once a driver has read the real name, the hub keeps it. */
const names: Record<string, { brand: string; name: string }> = (() => { try { return JSON.parse(localStorage.getItem("names") ?? "{}") ?? {}; } catch { return {}; } })();
const withNames = (list: AnyDevice[]) => list.map((d) => typeof names[d.id]?.name === "string" ? { ...d, brand: String(names[d.id].brand ?? ""), name: names[d.id].name } : d);
function learnName(device: AnyDevice, { brand, name }: { brand?: string; name?: string }) {
  if (!name?.trim() || !brand?.trim()) return;
  const short = name.toLowerCase().startsWith(brand.toLowerCase()) ? name.slice(brand.length).trim() : name.trim();
  if (!short || (device.brand === brand && device.name === short)) return;
  names[device.id] = { brand, name: short };
  Object.assign(device, names[device.id]);
  try { localStorage.setItem("names", JSON.stringify(names)); } catch { /* it is read again next time */ }
  model.others = withNames([...(model.others ?? [])]);
  void loadPhoto(device.id);
}

let otherKind: "mouse" | "keyboard" = "mouse";
async function readOther(o: OtherView) {
  const status = await within(8000, otherClient!.readStatus()) as { brand?: string; name?: string };
  o.status = status;
  learnName(o.device, status);
  const read = otherKind === "mouse" ? genericMouse(status as never, otherClient!) : genericKeyboard(status as never, otherClient!);
  Object.assign(o, read);
}
async function openOther(device: AnyDevice) {
  const o: OtherView = { device, loading: true, error: null, note: null, facts: [], controls: null };
  model.other = o; model.view = "other";
  mouseUi.tracking = false;
  painter.resetTester();
  draw();
  await otherQueue.add("open", async () => {
    await closeOther();
    try {
      const found = await connectOther(device);
      if (found) {
        otherClient = found.client; otherKind = found.kind;
        await within(8000, Promise.resolve(otherClient.open?.()));
        await readOther(o);
      }
    } catch (e) { o.error = `Could not read it: ${(e as Error).message}`; diag.add("error", `other device: ${(e as Error).message}`); }
    o.loading = false;
    if (model.other === o && model.view === "other") draw();
  });
}
async function closeOther() {
  const c = otherClient;
  otherClient = null;
  await c?.close?.().catch(() => {});
}
async function writeOther(id: string, value: string, checked: boolean) {
  const o = model.other;
  if (!o) return;
  await otherQueue.add(id, async () => {
    if (!otherClient) return problem("The device is not connected any more.");
    note("Saving…");
    try {
      await within(8000, applyGeneric(otherClient, id, value, checked, o.status));
      await readOther(o);
      const now = o.controls?.find((c) => c.id === id);
      const want = now?.kind === "toggle" ? checked : now?.kind === "choice" ? value : Number(value);
      if (now && now.value !== want) problem(`The device did not keep that value. It is on ${now.value} now.`);
      else say("Saved to the device.");
    } catch (e) { diag.add("error", `other device ${id}: ${(e as Error).message}`); await readOther(o).catch(() => {}); problem((e as Error).message); }
  });
}
window.hub?.onDevicesChanged?.(() => {
  refreshSoon();
  // A mouse that was put on its cable, or taken off it, needs a few seconds until it answers there and says that it charges.
  for (const ms of [1500, 5000]) setTimeout(() => { if (mouseAsleep) wakeMouse(true); else void refreshBattery(true); }, ms);
});

let pending: ReturnType<typeof setTimeout> | null = null;
function refreshSoon() {
  if (pending) clearTimeout(pending);
  pending = setTimeout(() => { pending = null; refresh().catch((e) => problem(e.message)); }, 300);
}

let wokeAt = 0;
function wakeMouse(now: unknown = false) {
  if (!mouseAsleep || mouseQueue.busy || (now !== true && Date.now() - wokeAt < 3000)) return;
  wokeAt = Date.now();
  void mouseQueue.add("refresh", () => refreshMouse(lastFound.mouse));
}

/**
 * Queues one keyboard write; `key` names the control, so a newer value for it replaces one still waiting.
 * The keyboard is made to run what was saved, unless `load` is false (nothing was saved, or the change does that itself).
 * Its light stays as it is on the keyboard, unless `load` is "light": then the change is about the light, or brings its own.
 * The board is read again and the page redrawn once nothing else is waiting. Resolves to true when it saved.
 */
async function keyboardWrite(key: string, label: string, run: (ops: WootingOps, client: WootingHidClient) => Promise<unknown>, load: boolean | "light" = true): Promise<boolean> {
  let saved = false;
  await keyboardQueue.add(key, async () => {
    let failure: string | null = null;
    note(`${label}…`);
    diag.add("note", label);
    try {
      if (!keyboardClient) throw new Error("The keyboard is not connected.");
      if (!keyboardOps) throw new Error("The hub could not tell which profile is active, so nothing was written.");
      const active = await keyboardOps.activeProfile();
      if (active !== null && active !== keyboardOps.profile) {
        throw new Error("The keyboard is on another profile now, so nothing was written. The hub shows that profile now: make the change again.");
      }
      const ops = keyboardOps, client = keyboardClient;
      if (load) {
        const { running, counter } = await ops.commit(() => run(ops, client), { light: load === "light" });
        diag.add("note", `saved; running it: ${running ? "yes" : "no"}; save counter ${counter ?? "unknown"}`);
      } else await run(ops, client);
      saved = true;
    } catch (err) {
      failure = (err as Error).message;
      diag.add("error", `${label}: ${failure}`);
    }
    if (failure) lastProblem = failure;
    if (keyboardQueue.waiting > 0) return; // the last one in the queue reads back and reports
    pendingKeyboard.clear();
    await reloadKeyboard().catch((e) => diag.add("error", `re-read: ${(e as Error).message}`));
    if (lastProblem) problem(`${lastProblem} (Settings has a "Copy diagnostics" button.)`);
    else if (load && model.keyboard?.data?.running) problem("Saved, but the keyboard still runs its old settings. Unplug it, plug it in again and check.");
    else say("Saved to the keyboard.");
    lastProblem = null;
  });
  return saved;
}
let lastProblem: string | null = null;
/** From this firmware on the keyboard keeps a profile's effects while Tachyon is on (Wootility checks the same). */
const KEEPS_EFFECTS = "2.10.0";

/** Queues one mouse change. The edit is built when it runs, from what the mouse holds then. */
async function mouseWrite(key: string, build: () => LycanEdit | null) {
  await mouseQueue.add(key, async () => {
    let failure: string | null = null;
    note("Saving…");
    try {
      const edit = build();
      if (!mouseClient || !model.mouse) throw new Error("The mouse is not connected.");
      if (edit) model.mouse.state = await mouseClient.apply(edit);
    } catch (err) {
      failure = (err as Error).message;
      diag.add("error", `mouse: ${failure}`);
      if (mouseClient && model.mouse) model.mouse.state = await mouseClient.readState().catch(() => model.mouse?.state ?? null);
    }
    if (mouseQueue.waiting === 0) pendingMouse.clear();
    if (failure) problem(failure); else if (mouseQueue.waiting === 0) say("Saved to the mouse.");
  });
}

/** Colors the selected keys, or the whole keyboard when none is selected. */
async function paint(hex: string) {
  const keys = [...kbUi.selection], color = hexToRgb565(hex);
  await keyboardWrite(`paint ${keys}`, keys.length ? `Painting ${keys.length} key${keys.length === 1 ? "" : "s"}` : "Painting the keyboard",
    (ops) => keys.length ? ops.setKeyColors(Object.fromEntries(keys.map((k) => [k, color]))) : ops.setRgbColor(color));
}

const nameOf = (slot: number) => model.keyboard?.data?.profileNames[slot] || `Profile ${slot + 1}`;
/** Keeps a copy in the hub of what is about to be replaced or deleted. If it can't be read, nothing is replaced. */
async function keepFirst(ops: WootingOps, name: string, why: string) {
  const file = await ops.exportProfile(name);
  kbUi.saved = await window.hub?.profiles?.keep?.(file, why).catch((e: Error) => { diag.add("error", `safety copy: ${e.message}`); return undefined; }) ?? kbUi.saved;
}
const activeName = () => { const d = model.keyboard?.data; return d && d.activeProfile !== null ? d.profileNames[d.activeProfile] ?? `Profile ${d.activeProfile + 1}` : "Profile"; };
let chosenBackup: ProfileBackup | null = null;
function saveFile(name: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
function chooseBackup() {
  const input = document.createElement("input");
  input.type = "file"; input.accept = ".json";
  input.addEventListener("change", async () => {
    try {
      chosenBackup = JSON.parse(await input.files![0].text()) as ProfileBackup;
      if (typeof chosenBackup?.blocks !== "object") throw 0;
      kbUi.confirmImport = String(chosenBackup.name || "unnamed").slice(0, 60);
      draw();
    } catch { chosenBackup = null; problem("That file is not a keyboard profile backup from this hub."); }
  });
  input.click();
}

async function remapKey(matrix: number, code: number) {
  if (!remapService || !model.keyboard?.data?.layers) return problem("Remapping is not available on this keyboard.");
  const layer = kbUi.layer;
  await keyboardWrite(`remap ${layer} ${matrix}`, "Remapping", () => remapService!.setKey(layer, matrix, code));
}

function akcFields(): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = {};
  root.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[data-akc-field]").forEach((el) => {
    if (el instanceof HTMLInputElement && el.type === "number" && el.value === "") return; // left on the keyboard's default
    out[el.dataset.akcField!] = el instanceof HTMLInputElement && el.type === "checkbox" ? el.checked : el.value;
  });
  return out;
}

function rapidForm() {
  return {
    on: root.querySelector<HTMLInputElement>('[data-edit="keyRtEnabled"]')?.checked ?? false,
    mm: Number(root.querySelector<HTMLInputElement>('input[type="number"][data-edit="keyRtSensitivity"]')?.value || NaN),
    continuous: root.querySelector<HTMLInputElement>('[data-edit="keyRtContinuous"]')?.checked ?? false,
    split: root.querySelector<HTMLInputElement>('[data-edit="keyRtSplit"]')?.checked ?? false,
    releaseMm: Number(root.querySelector<HTMLInputElement>('input[type="number"][data-edit="keyRtRelease"]')?.value || NaN) || undefined,
  };
}


root.addEventListener("click", async (e) => {
  const target = (e.target as HTMLElement).closest("[data-action]") as HTMLElement | null;
  if (!target) return;
  // A problem reported by this very click (a number box losing focus) must stay readable.
  if (model.message && Date.now() - messageAt > 400) { setMessage(null); root.querySelector(".toast")?.remove(); }
  const action = target.dataset.action;
  if (action !== "remap-restore") kbUi.confirmRestore = false;
  if (action && /^(snd|flt)-/.test(action)) return void await sounds.click(action, target.dataset);
  if (action?.startsWith("deck-")) return void await decks.click(action, target.dataset);
  if (action?.startsWith("cam-")) return void await cams.click(action, target.dataset);
  if (action?.startsWith("pad-")) return void await pads.click(action, target.dataset);
  const confirmed = kbUi.confirmImport;
  kbUi.confirmCopy = null; kbUi.confirmImport = null; kbUi.confirmLight = false; kbUi.confirmDelete = false;
  kbUi.confirmSave = null; kbUi.confirmLoad = null; kbUi.confirmForget = null;
  const d = target.dataset;
  if (target.classList.contains("nav")) closeDrawer();
  if (action && (action === "home" || action === "settings" || action.startsWith("open-"))) visit++;
  switch (action) {
    case "rescan": await refresh(); break;
    case "theme":
      remembered.mat = d.theme!; remember(); draw();
      break;
    case "glow": remembered.glow = d.glow || null; remember(); draw(); break;
    case "rail": toggleRail(); break;
    case "desk": remembered.desk = d.desk || null; remember(); draw(); break;
    case "settings":
      model.view = "settings"; mouseUi.capturing = null; draw();
      model.app = await window.hub?.settings?.().catch(() => null) ?? model.app; // Windows may have changed its mind meanwhile
      if (model.view === "settings") draw();
      if (model.newVersion && !model.update) root.querySelector<HTMLElement>('[data-action="update-check"]')?.click(); // already known to be out: show what is in it
      break;
    case "update-check": {
      const show = (u: UpdateView | null) => { model.update = u; if (model.view === "settings") draw(); };
      show({ state: "checking" });
      show(await window.hub!.checkUpdate!().catch((e: Error): UpdateView => ({ state: "error", error: e.message })));
      break;
    }
    case "update-install": {
      const u = model.update;
      if (u?.state !== "available") break;
      model.update = { state: "downloading", version: u.version, percent: 0 }; draw();
      const wrong = await window.hub!.installUpdate!().catch((e: Error) => e.message);
      if (wrong) { model.update = { state: "error", error: wrong }; draw(); }
      break;
    }
    case "backup-save": {
      const done = await window.hub!.backup!.save().catch((e: Error) => ({ error: e.message }));
      if (done) { if ("error" in done) problem(`The backup could not be saved: ${done.error}`); else say(`Everything is in "${done.file}".`); }
      break;
    }
    case "backup-open": {
      const found = await window.hub!.backup!.open().catch((e: Error) => ({ error: e.message }));
      if (!found) break;
      if ("error" in found) { problem(found.error); break; }
      model.backup = found; if (model.view === "settings") draw(); break;
    }
    case "backup-no": model.backup = null; draw(); break;
    case "backup-yes": {
      model.backup = null; draw();
      const wrong = await window.hub!.backup!.apply().catch((e: Error) => e.message);
      if (wrong) problem(`The backup could not be brought back: ${wrong}`); else say("Everything is back. The hub starts its page anew.");
      break;
    }
    case "own-photo": chooseOwnPhoto(d.id!); break;
    case "own-photo-clear": {
      const q = photoRequest(d.id!);
      if (q) { await window.hub?.setPhoto?.(q, null); await loadPhoto(d.id!, true); }
      break;
    }
    case "open-keyboard": model.view = "keyboard"; draw(); break;
    case "open-mouse": model.view = "mouse"; mouseUi.tracking = false; mouseUi.diy = undefined; painter.resetTester(); draw(); break;
    case "home": model.view = "home"; mouseUi.capturing = null; draw(); if (otherClient) void otherQueue.add("close", closeOther); break;
    case "open-sound": await goTo("sound", sounds.open(d.id!)); break;
    case "open-deck": await goTo("deck", decks.open(d.id!)); break;
    case "open-camera": await goTo("camera", cams.open(d.id!)); break;
    case "open-pad": { const read = pads.open(d.id!); await goTo("pad", Promise.resolve()); await read; break; }
    case "open-other": {
      const device = model.others?.find((o) => o.id === d.id);
      if (device) await openOther(device);
      break;
    }
    case "dpi-split": {
      const i = Number(d.stage);
      mouseUi.split = mouseUi.split.includes(i) ? mouseUi.split.filter((s) => s !== i) : [...mouseUi.split, i];
      draw();
      break;
    }
    case "dpi-join": {
      const i = Number(d.stage);
      mouseUi.split = mouseUi.split.filter((s) => s !== i);
      await mouseWrite(`dpi ${i}`, () => { const x = model.mouse?.state?.stages[i]?.x; return x ? { kind: "dpiStage", stage: i, x, y: x } : null; });
      break;
    }
    case "stage-add": case "stage-remove": {
      const by = action === "stage-add" ? 1 : -1;
      await mouseWrite("stages", () => { const s = model.mouse?.state; if (!s) return null; const count = s.stageCount + by; return { kind: "stageCount", count, active: Math.min(s.activeStage, count - 1) }; });
      break;
    }
    case "track": mouseUi.tracking = !mouseUi.tracking; painter.resetRate(); draw(); break;
    case "capture-cancel": mouseUi.capturing = null; draw(); break;
    case "dpi-preset": {
      const { stage, value } = d;
      await mouseWrite(`dpi ${stage}`, () => editFromControl({ edit: "dpi", stage }, value ?? "", false, null));
      break;
    }
    case "profile": {
      const slot = Number(d.slot), wrong = profileProblem(slot, model.keyboard?.status?.profileCount ?? null);
      if (wrong) return problem(wrong);
      await keyboardWrite("profile", "Switching profile", (ops) => ops.activate(slot), false);
      break;
    }
    case "profile-new": kbUi.newProfile = true; kbUi.newName = undefined; draw(); root.querySelector<HTMLInputElement>("[data-new-profile]")?.select(); break;
    case "profile-new-cancel": kbUi.newProfile = false; draw(); break;
    case "profile-create": {
      const name = root.querySelector<HTMLInputElement>("[data-new-profile]")?.value ?? "", start = d.start === "clean" ? "clean" : "copy";
      const made = await keyboardWrite("profile-create", "Making the new profile", async (ops) => ops.activate(await ops.addProfile(name, start)), false);
      if (made) { kbUi.newProfile = false; draw(); }
      break;
    }
    case "profile-delete-ask": kbUi.confirmDelete = true; draw(); break;
    case "profile-delete": {
      const slot = Number(d.slot);
      // The keyboard may have been switched meanwhile; keyboardWrite refuses then, so the right profile goes.
      await keyboardWrite("profile-delete", "Deleting the profile", async (ops) => { await keepFirst(ops.forProfile(slot), nameOf(slot), "before it was deleted"); await ops.removeProfile(slot); }, false);
      break;
    }
    case "kb-tab": kbUi.tab = d.tab as KbTab; kbUi.picked = null; kbUi.enter = true; remembered.tab = kbUi.tab; remember(); draw(); kbUi.enter = false; break;
    case "kb-layer": kbUi.layer = Number(d.layer); draw(); break;
    case "select-all": kbUi.selection = [...ALL_MATRIX]; draw(); break;
    case "clear-selection": kbUi.selection = []; draw(); break;
    case "select-group": {
      const keys = QUICK_SELECTIONS.find((g) => g.id === d.group)?.keys ?? [];
      // A second press on the same group takes it away again.
      kbUi.selection = keys.every((k) => kbUi.selection.includes(k)) ? kbUi.selection.filter((k) => !keys.includes(k)) : [...new Set([...kbUi.selection, ...keys])];
      draw();
      break;
    }
    case "actuation-preset": {
      const keys = [...kbUi.selection], mm = Number(d.mm);
      await keyboardWrite(`actuation ${keys}`, `Saving actuation for ${keys.length} key${keys.length === 1 ? "" : "s"}`, (ops) => ops.setActuation(keys, mm));
      break;
    }
    case "paint": await paint(d.color!); break;
    case "keep-running": await keyboardWrite("use-saved", "Saving what the keyboard runs", (ops) => ops.keepRunning()); break;
    case "use-saved": await keyboardWrite("use-saved", "Loading the saved settings", (ops) => ops.useSaved()); break;
    case "lights-on": {
      const data = model.keyboard?.data;
      if (data) await keyboardWrite("rgbBrightness", "Turning the lights on", (ops) => ops.setRgbBrightness(brightnessRaw(lightLimit(data, kbUi))), "light");
      break;
    }
    case "light-unlock-ask": kbUi.confirmLight = true; draw(); break;
    case "light-unlock": kbUi.lightUnlocked = true; draw(); break;
    case "light-unlock-cancel": draw(); break;
    case "profile-rename": {
      const name = root.querySelector<HTMLInputElement>("[data-profile-name]")?.value ?? "";
      await keyboardWrite("rename", "Renaming the profile", (ops) => ops.rename(name));
      break;
    }
    case "profile-copy-ask": kbUi.confirmCopy = Number(d.slot); draw(); break;
    case "profile-ask-cancel": chosenBackup = null; draw(); break;
    case "profile-copy": {
      const slot = Number(d.slot), wrong = profileProblem(slot, model.keyboard?.status?.profileCount ?? null);
      if (wrong) return problem(wrong);
      await keyboardWrite("copy", "Copying the profile", async (ops) => { await keepFirst(ops.forProfile(slot), nameOf(slot), `before "${activeName()}" was copied over it`); await importProfile(ops.forProfile(slot), await ops.exportProfile(activeName())); });
      break;
    }
    case "profile-export": { const file = await readProfile(); if (file) saveProfileFile(file); break; }
    case "profile-save": {
      const same = kbUi.saved?.find((p) => !p.auto && p.name === activeName());
      if (same) { kbUi.confirmSave = same.id; draw(); } else await saveToHub();
      break;
    }
    case "profile-save-new": await saveToHub(); break;
    case "profile-save-over": await saveToHub(d.id); break;
    case "saved-load-ask": kbUi.confirmLoad = d.id!; draw(); break;
    case "saved-load": {
      const file = await savedProfile(d.id!);
      if (file) await keyboardWrite("saved-load", `Loading "${file.name}"`, async (ops) => { await keepFirst(ops, activeName(), `before "${file.name}" was loaded`); await importProfile(ops, file); await ops.rename(file.name); }, "light");
      break;
    }
    case "saved-add": {
      const file = await savedProfile(d.id!);
      if (file) await keyboardWrite("profile-create", `Adding "${file.name}"`, async (ops) => ops.activate(await ops.addProfile(file.name, file)), false);
      break;
    }
    case "saved-file": { const file = await savedProfile(d.id!); if (file) saveProfileFile(file); break; }
    case "saved-delete-ask": kbUi.confirmForget = d.id!; draw(); break;
    case "saved-delete": kbUi.saved = await window.hub!.profiles!.remove(d.id!).catch(() => kbUi.saved ?? []); note("Deleted from the hub.", 4000); draw(); break;
    case "profile-import": chooseBackup(); break;
    case "profile-import-yes": {
      const file = chosenBackup;
      chosenBackup = null;
      if (file && confirmed) await keyboardWrite("import", "Restoring the backup", async (ops) => { await keepFirst(ops, activeName(), "before a file was loaded"); await importProfile(ops, file); }, "light");
      break;
    }
    case "pick-code": kbUi.picked = kbUi.picked === Number(d.code) ? null : Number(d.code); draw(); break;
    case "key": {
      // Mouse selection is handled on pointer down (see below), so a drag can select several keys.
      // Enter or Space on a focused key arrives as a click with no pointer (detail 0).
      if (kbUi.tab !== "remap") {
        if ((e as MouseEvent).detail === 0 && SELECTING_TABS.has(kbUi.tab)) { kbUi.selection = toggleSelection(kbUi.selection, Number(d.matrix)); draw(); }
        break;
      }
      const matrix = Number(d.matrix);
      if (kbUi.picked !== null) await remapKey(matrix, kbUi.picked);
      else problem("Pick a key from the list first, or drag one onto this key.");
      break;
    }
    case "reset-actuation": {
      const keys = [...kbUi.selection];
      await keyboardWrite(`actuation ${keys}`, "Resetting actuation", (ops) => ops.setActuation(keys, null));
      break;
    }
    case "reset-rapid": {
      const keys = [...kbUi.selection];
      await keyboardWrite(`rapid ${keys}`, "Removing Rapid Trigger", (ops) => ops.setRapid(keys, null));
      break;
    }
    case "copy-diag": {
      const text = await diagnosticsText();
      const area = root.querySelector<HTMLTextAreaElement>("details.diag textarea");
      if (area) { area.value = text; area.select(); }
      try { await navigator.clipboard.writeText(text); note("Diagnostics copied.", 4000); }
      catch { note("Select the text in the box and copy it with Ctrl+C.", 8000); }
      break;
    }
    case "remap-restore-ask": kbUi.confirmRestore = true; draw(); break;
    case "remap-restore-cancel": draw(); break;
    case "remap-restore":
      kbUi.confirmRestore = false;
      if (!remapService || !model.keyboard?.data?.layers) return problem("Remapping is not available on this keyboard.");
      await keyboardWrite("remap restore", "Restoring the main layer", () => remapService!.restoreDefaultMain());
      break;
    case "akc-kind": kbUi.akcKind = d.kind as AkcKind; draw(); break;
    case "akc-cancel": kbUi.akcKind = null; draw(); break;
    case "akc-save": {
      if (!kbUi.akcKind) break;
      const req = akcRequest(kbUi.akcKind, akcFields(), kbUi.selection);
      if (!req.ok) return problem(req.error);
      const { keyIndex, payload } = req, kind = kbUi.akcKind;
      const saved = await keyboardWrite(`akc ${keyIndex}`, "Saving advanced key", (ops) => ops.editAkc(keyIndex, 0, payload));
      if (saved && kbUi.akcKind === kind) { kbUi.akcKind = null; kbUi.selection = []; draw(); } // on failure the form stays filled in
      break;
    }
    case "akc-remove": {
      const entry = model.keyboard?.data?.akc?.[Number(d.index)];
      if (entry) await keyboardWrite(`akc ${entry.key}`, "Removing advanced key", (ops) => ops.editAkc(entry.key, entry.layer, null));
      break;
    }
  }
});

// Drag a key from the palette onto a key on the board.
root.addEventListener("dragstart", (e) => {
  const chip = (e.target as HTMLElement).closest("[data-code]") as HTMLElement | null;
  if (chip && e.dataTransfer) { e.dataTransfer.setData("text/x-wooting-code", chip.dataset.code!); e.dataTransfer.effectAllowed = "copy"; }
});
root.addEventListener("dragover", (e) => {
  const key = (e.target as HTMLElement).closest('[data-drop="remap"]') as HTMLElement | null;
  if (key) { e.preventDefault(); key.classList.add("drop-target"); }
});
root.addEventListener("dragleave", (e) => {
  (e.target as HTMLElement).closest('[data-drop="remap"]')?.classList.remove("drop-target");
});
root.addEventListener("drop", async (e) => {
  const key = (e.target as HTMLElement).closest('[data-drop="remap"]') as HTMLElement | null;
  const code = e.dataTransfer?.getData("text/x-wooting-code");
  if (!key || !code) return;
  e.preventDefault();
  key.classList.remove("drop-target");
  await remapKey(Number(key.dataset.matrix), Number(code));
});

// While dragging a slider: move the partner box and the fill, but do not touch the device.
/** What each color box in Settings changes. */
const COLOR_BOXES: Record<string, (color: string) => Partial<Look>> = {
  deskColor: (desk) => ({ desk }), glowColor: (glow) => ({ glow }),
  customGround: (ground) => ({ mat: "custom", custom: { ...remembered.custom, ground } }), customAccent: (accent) => ({ mat: "custom", custom: { ...remembered.custom, accent } }),
};
root.addEventListener("input", (e) => {
  const el = e.target as HTMLInputElement;
  // Colors are shown at once, and kept when the color box closes.
  if (el.dataset.edit && el.dataset.edit in COLOR_BOXES) return applyLook({ ...remembered, ...COLOR_BOXES[el.dataset.edit](el.value) });
  if (/^(number|text|password|textarea)$/.test(el.type)) el.dataset.typing = "1";
  if (el.dataset.pair) syncPair(root, el);
  cams.preview(el);
  if (el.dataset.newProfile !== undefined) kbUi.newName = el.value;
  // The actuation lines on the keys and in the switch follow the slider before anything is saved.
  if (el.dataset.edit === "keyActuation" && el.value) painter.previewActuation(Number(el.value), kbUi.selection);
  if (el.dataset.edit === "actuation" && el.value) painter.previewActuation(Number(el.value), ALL_MATRIX.filter((m) => model.keyboard?.data?.actuation[m] === undefined));
});

// On release (or Enter / leaving a number box): save once.
root.addEventListener("change", async (e) => {
  const el = e.target as HTMLInputElement | HTMLSelectElement;
  const edit = el.dataset.edit;
  delete el.dataset.typing;
  if (el.tagName === "SELECT") {
    endPress(); // choosing from a dropdown can end a press without a pointerup
    if (lastInput === "pointer") el.blur(); // or the next key you test would pick another entry
  }
  if (!edit) return;
  if (/^(snd|hs|flt)-/.test(edit)) return void await sounds.change(edit, el);
  if (edit.startsWith("deck-")) return void await decks.change(edit, el);
  if (edit.startsWith("cam-")) return void await cams.change(edit, el);
  if (edit.startsWith("pad-")) return void await pads.change(edit, el);
  const value = Number(el.value || NaN), checked = (el as HTMLInputElement).checked ?? false;
  const keys = [...kbUi.selection];
  /** Checks, keeps the new value on screen while it saves, then queues the write. */
  const send = async (label: string, run: (ops: WootingOps) => Promise<unknown>, wrong: string | null = null) => {
    if (wrong) return void problem(wrong);
    pendingKeyboard.set(el, selectionKey());
    await keyboardWrite(edit.startsWith("key") ? `${edit} ${keys}` : edit, label, run, edit === "rgbBrightness" ? "light" : true);
  };
  switch (edit) {
    case "keyActuation":
      return send(`Saving actuation for ${keys.length} key${keys.length === 1 ? "" : "s"}`, (ops) => ops.setActuation(keys, value), actuationProblem(value));
    case "keyRtEnabled":
    case "keyRtSensitivity":
    case "keyRtContinuous":
    case "keyRtSplit":
    case "keyRtRelease": {
      const form = rapidForm();
      const target = rapidEdit(edit, edit === "keyRtSensitivity" ? { ...form, mm: value } : edit === "keyRtRelease" ? { ...form, releaseMm: value } : form);
      return send("Saving Rapid Trigger", (ops) => ops.setRapid(keys, target), "sensitivityMm" in target ? sensitivityProblem(target.sensitivityMm!) ?? (target.secondarySensitivityMm ? sensitivityProblem(target.secondarySensitivityMm) : null) : null);
    }
    case "actuation": return send("Saving default actuation", (ops) => ops.setBase({ actuationMm: value }), actuationProblem(value));
    case "rtEnabled": return send(checked ? "Turning Rapid Trigger on" : "Turning Rapid Trigger off", (ops) => ops.setBase({ rapidTriggerEnabled: checked }));
    case "rtSensitivity": return send("Saving Rapid Trigger sensitivity", (ops) => ops.setBase({ rapidTriggerSensitivityMm: value }), sensitivityProblem(value));
    case "tachyon": {
      kbUi.lightUnlocked = false;
      const fw = model.keyboard?.status?.firmwareVersion, keepsEffects = !fw || compareVersions(fw, KEEPS_EFFECTS) >= 0;
      return send(checked ? "Turning Tachyon mode on" : "Turning Tachyon mode off", (ops) => ops.setTachyon(checked, keepsEffects));
    }
    case "rgbBrightness": {
      const data = model.keyboard?.data, limit = data ? lightLimit(data, kbUi) : 100;
      return send("Saving brightness", (ops) => ops.setRgbBrightness(brightnessRaw(value)), value >= 0 && value <= limit ? null : `Brightness must be 0 to ${limit} %${limit < 100 ? " while Tachyon mode is on" : ""}.`);
    }
    case "rgbEffect": { const effect = el.value; return send("Saving effect", (ops) => ops.setRgbEffect(effect)); }
    case "rgbColor": case "keyColor": return paint(el.value);
    case "effectOption": {
      const data = model.keyboard?.data, effect = data?.rgb?.effect;
      if (!effect || !data?.effectLayer) return;
      const v = el.type === "checkbox" ? checked : el.type === "color" ? hexToRgb565(el.value) : value;
      if (typeof v === "number" && !(Number.isInteger(v) && v >= 0 && v <= 0xffff)) return void problem("Type a whole number.");
      const { kind: _kind, ...now } = data.effectLayer as Record<string, never>;
      return send("Saving effect", (ops) => ops.setRgbEffect(effect, { ...now, [el.dataset.key!]: v }));
    }
    case "tickRate": return send("Saving timing", (ops) => ops.setBase({ tickRate: value as 0 | 1 | 2 }));
    case "dimMinutes": case "offMinutes":
      return send("Saving light timer", (ops) => ops.setGlobal({ [edit]: value }), Number.isInteger(value) && value >= 1 && value <= 120 ? null : "The time must be 1 to 120 whole minutes.");
    case "debounceFilter": case "invertNumLock": return send("Saving keyboard setting", (ops) => ops.setGlobal({ [edit]: checked } as Partial<GlobalSettings>));
    case "photos":
      remembered.photos = checked;
      remember();
      if (checked) { photoAsked.clear(); loadPhotos(); } else { photoAsked.clear(); model.photos = {}; draw(); }
      return;
    case "deskColor": case "glowColor": case "customGround": case "customAccent": Object.assign(remembered, COLOR_BOXES[edit](el.value)); remember(); return draw();
    case "textSize":
      if (!(value >= TEXT_MIN && value <= TEXT_MAX)) return void problem(`The text size must be ${TEXT_MIN} to ${TEXT_MAX} %.`);
      remembered.textSize = lookFrom({ textSize: value }).textSize; remember(); return draw();
    case "bold": case "calm": remembered[edit] = checked; remember(); return draw();
    case "diy": mouseUi.diy = checked; return draw();
    case "openAtLogin": case "startHidden": case "closeToTray": case "tellUpdates":
      try { model.app = await window.hub!.saveSettings!({ [edit]: checked }); } catch { problem("Windows did not accept that. Nothing was changed."); }
      if (edit === "tellUpdates") lookForNew();
      return draw();
    case "photoColor": {
      const q = photoRequest(el.dataset.id!);
      if (q) { remembered.colors = { ...remembered.colors, [q.name]: el.value }; remember(); await loadPhoto(el.dataset.id!); }
      return;
    }
    case "generic": return writeOther(el.dataset.id!, el.dataset.values ? el.dataset.values.split(",")[value] ?? "" : el.value, checked);
    case "button": if (el.value === "shortcut") { mouseUi.capturing = el.dataset.button!; return draw(); }
  }
  if (el.value.trim() === "") return draw(); // an emptied box: show the mouse's value again
  const data = { ...el.dataset }, raw = el.value;
  pendingMouse.set(el, "");
  await mouseWrite([edit, data.stage ?? data.button ?? ""].join(" "), () => editFromControl(data, raw, checked, model.mouse?.state ?? null));
});

async function diagnosticsText() {
  const kb = model.keyboard, noted = await window.hub?.journal?.().catch(() => []) ?? [];
  return diag.toText([
    `Peripheral Hub ${pkg.version}`,
    `Keyboard: ${kb?.name ?? "none"}, firmware ${kb?.status?.firmwareVersion ?? "?"}, active profile slot ${kb?.data?.activeProfile ?? "?"} (0-based)`,
    `Mouse: ${model.mouse?.name ?? "none"}${mouseHandle ? `, through ${mouseHandle.productId === 0x3854 ? "its receiver" : "its cable"}` : ""}${(lastFound.mouse?.ways.length ?? 0) > 1 ? " (both are plugged in)" : ""}`,
    `Sound: ${sounds.gear.map((g) => `${g.brand} ${g.name} (${g.mics.length} in, ${g.outs.length} out${g.usb ? `, ${g.usb.vendorId.toString(16).padStart(4, "0")}:${g.usb.productId.toString(16).padStart(4, "0")}` : ""})`).join(", ") || "none"}`,
    `Decks: ${decks.decks.map((d) => `${d.name} (${d.state})`).join(", ") || "none"}`,
    `Cameras: ${cams.cameras.map((c) => c.name).join(", ") || "none"}`, `Controllers: ${pads.controllers.map((c) => `${c.brand} ${c.name} (${c.id})`).join(", ") || "none"}`,
    ...(sounds.headsetTrace ? [`Headset, last said: ${sounds.headsetTrace}`] : []),
    ...(noted.length ? ["", "Noted by the program:", ...noted] : []),
  ]);
}
root.addEventListener("toggle", (e) => {
  const details = e.target as HTMLElement;
  if (details.matches?.("details.diag") && (details as HTMLDetailsElement).open) {
    const area = details.querySelector("textarea");
    if (area) void diagnosticsText().then((t) => { area.value = t; });
  }
}, true);

// Right-click a key in Remap: put back its original key (factory key on the main layer, nothing on Fn layers).
root.addEventListener("contextmenu", async (e) => {
  const key = (e.target as HTMLElement).closest('.key[data-matrix]') as HTMLElement | null;
  if (!key || kbUi.tab !== "remap" || !model.keyboard?.data?.layers) return;
  e.preventDefault();
  const code = restoreCode(kbUi.layer, Number(key.dataset.matrix));
  if (code !== null) await remapKey(Number(key.dataset.matrix), code);
});

// Selecting keys: click one, or press and drag across several. Starting on a selected key removes instead.
let sweep: { anchor: number; start: number[]; swept: number[]; at: Point } | null = null;
const SWEEP_STEP = 16; // px, well under the narrowest key
function keyAt([x, y]: Point) {
  const el = document.elementFromPoint(x, y)?.closest('.kb .key[data-matrix]') as HTMLElement | null;
  return el ? Number(el.dataset.matrix) : null;
}
function paintSelection(selection: readonly number[]) {
  root.querySelectorAll<HTMLElement>(".kb .key[data-matrix]").forEach((k) =>
    k.setAttribute("aria-pressed", String(selection.includes(Number(k.dataset.matrix)))));
}
root.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  pointerHeld = true;
  listen(window, "pointermove", dragged, true);
  if (model.view !== "keyboard" || !SELECTING_TABS.has(kbUi.tab)) return;
  const matrix = keyAt([e.clientX, e.clientY]);
  if (matrix === null) return;
  e.preventDefault();
  sweep = { anchor: matrix, start: [...kbUi.selection], swept: [matrix], at: [e.clientX, e.clientY] };
  paintSelection(dragSelection(sweep.start, matrix, sweep.swept));
});
function dragged(e: PointerEvent) {
  if (!(e.buttons & 1)) return endPress(); // released outside the window, or into a dropdown's list
  if (!sweep) return;
  const to: Point = [e.clientX, e.clientY];
  for (const p of pointsBetween(sweep.at, to, SWEEP_STEP)) {
    const matrix = keyAt(p);
    if (matrix !== null && !sweep.swept.includes(matrix)) sweep.swept.push(matrix);
  }
  sweep.at = to;
  paintSelection(dragSelection(sweep.start, sweep.anchor, sweep.swept));
}
function endPress() {
  if (!pointerHeld) return;
  pointerHeld = false;
  listen(window, "pointermove", dragged, false);
  if (sweep) {
    kbUi.selection = sweep.swept.length === 1 ? toggleSelection(sweep.start, sweep.anchor) : dragSelection(sweep.start, sweep.anchor, sweep.swept);
    sweep = null;
    draw();
  } else if (drawWaiting) setTimeout(draw); // after this press's own click or change event
}
// What nobody caught would otherwise be lost: it goes into the diagnostics.
window.addEventListener("error", (e) => diag.add("error", `unexpected: ${e.error?.stack ?? e.message}`.slice(0, 600)));
window.addEventListener("unhandledrejection", (e) => diag.add("error", `unexpected: ${(e.reason as Error)?.stack ?? e.reason}`.slice(0, 600)));

// ---- live keys and mouse

let lastInput: "pointer" | "key" = "key";
const nothingFocused = () => !document.activeElement || document.activeElement === document.body;
function testerKey(e: KeyboardEvent, down: boolean) {
  const el = root.querySelector<HTMLElement>(`[data-tester="keyboard"] [data-code="${CSS.escape(e.code)}"]`);
  el?.style.setProperty("--d", down ? "1" : "0");
  el?.classList.toggle("pressing", down);
  if (down) el?.classList.add("seen");
}
window.addEventListener("keydown", (e) => {
  lastInput = "key";
  if (mouseUi.capturing) {
    e.preventDefault(); e.stopPropagation();
    const button = mouseUi.capturing as "left", action = shortcutFromEvent(e);
    if (!action) return; // only Ctrl, Shift, Alt or Win so far
    mouseUi.capturing = null;
    if (action === "key:0:41") return draw(); // Esc alone: changed your mind
    draw();
    void mouseWrite(`button ${button}`, () => ({ kind: "button", button, action }));
    return;
  }
  const matrix = matrixForCode(e.code);
  if (painter.watchesKeys && matrix !== null && !e.repeat) { live.digital(matrix, true); painter.wake(); }
  testerKey(e, true);
  // Trying out keys must not scroll the page, and in the tester not do anything at all.
  if (nothingFocused() && !e.ctrlKey && (model.view === "other" && model.other?.device.kind === "keyboard" || (e.code === "Space" && model.view !== "mouse"))) e.preventDefault();
}, true);
window.addEventListener("keyup", (e) => {
  const matrix = matrixForCode(e.code);
  if (painter.watchesKeys && matrix !== null) { live.digital(matrix, false); painter.wake(); }
  testerKey(e, false);
}, true);
window.addEventListener("blur", () => { live.reset(); painter.releaseButtons(); if (painter.watchesKeys) painter.wake(); });
window.addEventListener("pointerdown", () => { lastInput = "pointer"; }, true);
window.addEventListener("mouseup", (e) => { if (e.button > 2) e.preventDefault(); }); // side buttons: no history to walk
// After a mouse click nothing keeps the keyboard focus, so keys pressed to try them out don't move a slider or press a button.
window.addEventListener("click", (e) => {
  if (e.detail > 0 && (document.activeElement as HTMLElement | null)?.matches("button, input[type=range], input[type=checkbox], input[type=radio]")) (document.activeElement as HTMLElement).blur();
});

/** The profile the keyboard is on, complete. Null when it could not be read; the reason is on screen then. */
async function readProfile(): Promise<ProfileBackup | null> {
  const name = activeName();
  let file: ProfileBackup | null = null;
  return (await keyboardWrite("export", "Reading the profile", async (ops) => { file = await ops.exportProfile(name); }, false)) ? file : null;
}
async function saveToHub(over?: string) {
  const file = await readProfile();
  if (!file || !window.hub?.profiles) return;
  try { kbUi.saved = await window.hub.profiles.save(file, over); say(`"${file.name}" is saved in the hub.`); } catch (e) { problem((e as Error).message.replace(/^.*Error: /, "")); }
}
async function savedProfile(id: string): Promise<ProfileBackup | null> {
  const file = await window.hub?.profiles?.get(id).catch(() => null) as ProfileBackup | null;
  if (!file || !validBackup(file)) { problem("That saved profile is damaged and can't be used. The keyboard was not changed."); return null; }
  return file;
}
function saveProfileFile(file: ProfileBackup) {
  saveFile(`${file.name.replace(/[^\p{L}\p{N} _-]/gu, "") || "Profile"} - keyboard profile.json`, JSON.stringify(file, null, 1));
  note("The file is ready.", 4000);
}
void window.hub?.profiles?.list().then((saved) => { kbUi.saved = saved; if (model.view === "keyboard") draw(); }).catch(() => {});

let resized: ReturnType<typeof setTimeout> | undefined;
window.addEventListener("resize", () => { clearTimeout(resized); resized = setTimeout(() => fitPhotos(root), 150); });

window.addEventListener("pointerup", endPress);
window.addEventListener("pointercancel", endPress);
window.addEventListener("blur", endPress);

// Back from another window: Wootility or mouse.xyz may have changed something in the meantime.
let leftAt = 0;
window.addEventListener("blur", () => { leftAt = Date.now(); });
window.addEventListener("focus", () => {
  if (!leftAt || Date.now() - leftAt < 1500) return;
  if (model.keyboard?.configurable && !keyboardQueue.busy) void keyboardQueue.add("refresh", () => refreshKeyboard(lastFound.keyboard));
  if (model.mouse?.configurable && !mouseQueue.busy) void mouseQueue.add("refresh", () => refreshMouse(lastFound.mouse));
});

// The profile and brightness keys on the keyboard itself: while the keyboard is on screen, the hub follows them.
async function followKeyboard() {
  if (document.hidden || model.view !== "keyboard" || !model.keyboard?.data || keyboardQueue.busy || !keyboardOps) return;
  const shown = keyboardOps.profile;
  await keyboardQueue.add("follow", async () => {
    const more = (model.keyboard?.status?.profileCount ?? 0) > 1;
    const now = more ? await diag.quietly(() => keyboardOps!.activeProfile()).catch(() => null) : shown;
    if (now === shown) {
      const light = await diag.quietly(() => keyboardOps!.runningLight()).catch(() => null), rgb = model.keyboard?.data?.rgb;
      if (light === null || !rgb || rgb.brightness === lightPercent(light) || keyboardQueue.waiting > 0) return;
      rgb.brightness = lightPercent(light);
      return draw();
    }
    if (now === null || keyboardQueue.waiting > 0) return;
    await reloadKeyboard();
    kbUi.newProfile = false;
    note(`The keyboard is on "${activeName()}" now.`, 4000);
    draw();
  }).catch(() => {});
}
setInterval(followKeyboard, 1500);

// The battery level, live: read every 10 seconds while someone can see it. On its battery, a mouse that nobody moves is
// left alone, so that asking never keeps it awake; on its cable it is always asked.
const BATTERY_MS = 10_000, REST_S = 45;
let batteryAt = Date.now();
async function refreshBattery(now = false) {
  if (document.hidden || (!now && Date.now() - batteryAt < BATTERY_MS - 500) || !mouseClient || !model.mouse?.configurable) return;
  if (mouseQueue.busy) return; // a refresh reads it too, and would have to wait for a mouse that doesn't answer
  if (!now && !model.mouse.battery?.charging && (await window.hub?.idleSeconds?.().catch(() => 0) ?? 0) > REST_S) return;
  batteryAt = Date.now();
  const client = mouseClient, battery = await diag.quietly(() => client.readBattery()).catch(() => null);
  if (!battery || !model.mouse || JSON.stringify(battery) === JSON.stringify(model.mouse.battery)) return;
  const first = !model.mouse.battery;
  model.mouse.battery = battery;
  if (first || !patchBattery(root, battery)) return draw();
  if (model.view === "home") drawnHtml = html(); // what is on the page now, so the next look at it finds nothing to do
}
setInterval(() => void refreshBattery(), BATTERY_MS);
// Volume and mute may be changed in Windows or on the device; a headset's battery is read along.
setInterval(() => { if (document.hidden) return; if (model.view === "home" || model.view === "sound") void sounds.follow(); }, 2000);
setInterval(() => { if (!document.hidden) void sounds.readBattery(); }, 15_000);

// Minimized: the key stream closes. Behind other windows the light previews hold still; in front again they go on.
window.addEventListener("focus", painter.stepEffect);
document.addEventListener("visibilitychange", () => { void followKeys(); void refreshBattery(); });

// Closing right after a change: a number box still being edited is saved, and the devices get everything.
window.hub?.onFinish?.(async () => {
  (document.activeElement as HTMLElement | null)?.blur();
  await Promise.all([keyboardQueue.idle(), mouseQueue.idle(), otherQueue.idle()]);
});
window.hub?.onUpdateProgress?.((percent) => {
  if (model.update?.state !== "downloading") return;
  model.update.percent = percent;
  if (model.view === "settings") draw();
});
/** Once a day at most, and only for who asked for it (electron/updater.ts). */
const lookForNew = () => void window.hub?.updateNotice?.().then((v) => { if (v !== (model.newVersion ?? null)) { model.newVersion = v; draw(); } }, () => {});
lookForNew(); setInterval(lookForNew, 3_600_000);
window.hub?.settings?.().then((app) => { model.app = app; if (model.view === "settings") draw(); }, () => {});

if (model.webhid) {
  navigator.hid.addEventListener("connect", refreshSoon);
  navigator.hid.addEventListener("disconnect", refreshSoon);
}
// The first page waits for the font, or every line would change its width a moment later. A font that doesn't come is not waited for.
void Promise.race([document.fonts.load('1rem "Atkinson Hyperlegible Next Variable"'), new Promise((r) => setTimeout(r, 400))]).catch(() => {}).then(() => {
  draw();
  refresh().catch((e) => problem(e.message));
});
loadFirmware();
