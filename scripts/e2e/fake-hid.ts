// Dev-only: a pretend Wooting 60HE (ARM) on navigator.hid, so the real app can be driven end to end
// in a browser. Status commands get fixed answers; profile data comes from the FakeWooting store.
import { createDeckService } from "../../electron/deck/service.ts";
import type { DecksView } from "../../electron/deck/host.ts";
import type { Deck } from "../../src/gear/deck.ts";
import { FakeWooting } from "../../test/fixtures/fake-wooting.ts";
import { WOOTING_60HE_LAYOUT } from "../../src/drivers/wooting/layout.ts";
import { encodeKeyMapping } from "../../src/drivers/wooting/keymap.ts";
import { encodeWootingRgbColors } from "@openmouse/keyboard-protocol/wooting";
import { dpiStageBytes } from "../../src/drivers/lycan/protocol.ts";
import { FakeLycan } from "../../test/fixtures/fake-lycan.ts";
import { FakeCloudAlpha } from "../../test/fixtures/fake-cloud-alpha.ts";
import type { SoundDevice, SoundChange } from "../../electron/sound/windows-sound.ts";
import { OFF } from "../../src/sound/chain.ts";
import type { FiltersView } from "../../src/gear/sound-screen.ts";

/** Scenario switches from the page address: ?pid=1400 (another board), ?mouse=asleep. */
const query = new URLSearchParams(location.search);

// Lycan 8K-3955 with a working settings memory (see test/fixtures/fake-lycan.ts), on its cable or with ?receiver wireless.
const mouse = new FakeLycan(query.has("receiver") ? 0x3854 : 0x4719);
mouse.collections = [{ usagePage: 0xff02, usage: 1, featureReports: [], inputReports: [{ reportId: 8, items: [{ reportSize: 8, reportCount: 16 }] }], outputReports: [{ reportId: 8, items: [{ reportSize: 8, reportCount: 16 }] }], children: [] }] as never;
const M = mouse.memory;
M[0] = 1; M[2] = 3; M[4] = 1; M[10] = 3; M[173] = 9; M[169] = 3; M[229] = 10; M[227] = 30; // 1000 Hz, 3 DPI stages, 2nd active, 1.2 mm lift-off, sleep 90 s
[800, 1600, 3200].forEach((dpi, i) => M.set(dpiStageBytes(dpi, dpi), 6912 + i * 6));
[1, 2, 4, 8, 16].forEach((p, i) => M.set([1, p, 0, (0x54 - p) & 255], 96 + i * 4)); // left, right, wheel, back, forward
mouse.silent = query.get("mouse") === "asleep";
(window as unknown as { __mouse: FakeLycan }).__mouse = mouse;
/** Puts the wireless mouse on a cable: "data" takes it over, "power" only charges, "slow" takes over after a while. */
let cable: FakeLycan | null = null;
(window as unknown as { __cable: (kind: "data" | "power" | "slow" | null, late?: boolean) => void }).__cable = (kind) => {
  mouse.battery = { ...mouse.battery, charging: kind !== null }; mouse.mouseGone = kind === "data" || kind === "slow";
  cable = kind && new FakeLycan(0x4719);
  if (cable) { cable.memory = mouse.memory; cable.collections = mouse.collections; cable.battery = mouse.battery; cable.silent = kind !== "data"; }
  if (kind === "slow") { const c = cable!; setTimeout(() => { c.silent = false; }, 2500); }
  (window as unknown as { __cabled: FakeLycan | null }).__cabled = cable;
  plugEvents[kind ? "connect" : "disconnect"]?.(); devicesChanged();
};
let devicesChanged = () => {};

// Sound: a Blue Yeti, a HyperX headset with its dongle, the PC's own sockets, and with ?cable a virtual cable.
const headset = new FakeCloudAlpha(); headset.state.battery = 73;
const PC = "{00000000-0000-0000-ffff-ffffffffffff}", end = (flow: "in" | "out", part: string, device: string, over: Partial<SoundDevice> = {}): SoundDevice => ({ id: `{0.0.${flow === "in" ? 1 : 0}.00000000}.{${part} ${device}}`, flow, device, part, kind: flow === "in" ? "microphone" : "speakers", container: PC, usb: null, volume: 0.8, db: -4.5, minDb: -30, maxDb: 12, muted: false, channels: [0.8, 0.8],
  format: { rate: 48000, bits: 16, channels: 2, float: false }, isDefault: false, isDefaultForCalls: false, enhancements: true, ...over });
const yeti = { container: "{aa}", usb: { vendorId: 0xb58e, productId: 0x9e84 } }, cloud = { container: "{bb}", usb: { vendorId: 0x03f0, productId: 0x098d } };
const ends: SoundDevice[] = query.has("nosound") ? [] : [end("in", "Microphone", "Yeti Stereo Microphone", { ...yeti, isDefault: true, isDefaultForCalls: true }), end("out", "Speakers", "Yeti Stereo Microphone", yeti), end("out", "Headphones", "HyperX Cloud Alpha Wireless", { ...cloud, kind: "headphones", isDefault: true, isDefaultForCalls: true }), end("in", "Microphone", "HyperX Cloud Alpha Wireless", { ...cloud, channels: [0.8] }),
  end("out", "Speakers", "Realtek(R) Audio"), end("in", "Line In", "Realtek(R) Audio", { kind: "line" }), end("out", "MAG 272Q X24", "NVIDIA High Definition Audio", { kind: "digital", container: "{cc}" }),
  ...(query.has("cable") ? [end("out", "CABLE Input", "VB-Audio Virtual Cable"), end("in", "CABLE Output", "VB-Audio Virtual Cable", { kind: "line" })] : [])];
const keptCameras: Record<string, Record<string, number | string>> = {}; Object.assign(window, { __cameras: keptCameras });
const soundCalls: { id: string; change: SoundChange }[] = [];
let filterState: FiltersView = { filters: OFF, mic: null, out: null, state: null }, tellState: (s: FiltersView["state"]) => void = () => {}, tellMeters: (m: { input: number; output: number; open: boolean; reduction: number }) => void = () => {};
Object.assign(window, { __ends: ends, __sound: soundCalls, __headset: headset, __filters: () => filterState, __filterState: (s: FiltersView["state"]) => { filterState.state = s; tellState(s); }, __meters: (m: never) => tellMeters(m) });
if (navigator.mediaDevices) { // Chrome's pretend microphone answers to the Yeti's name
  const real = navigator.mediaDevices.enumerateDevices.bind(navigator.mediaDevices);
  navigator.mediaDevices.enumerateDevices = async () => { const n = { audioinput: 0, audiooutput: 0, videoinput: 0 }, names = { audioinput: ends.filter((e) => e.flow === "in"), audiooutput: ends.filter((e) => e.flow === "out"), videoinput: [] as SoundDevice[] };
    return (await real()).filter((d) => !["default", "communications"].includes(d.deviceId) && (d.kind !== "videoinput" || query.has("gear"))).map((d) => { const e = names[d.kind][n[d.kind]++]; return { deviceId: d.deviceId, groupId: d.groupId, kind: d.kind, label: d.kind === "videoinput" ? "HD Pro Webcam C920 (046d:082d)" : e ? `${e.part} (${e.device})` : d.label, toJSON: () => ({}) } as MediaDeviceInfo; }); };
}

// With ?gear: a webcam (Chrome's pretend one, under a real name), an Xbox controller and a DualSense.
/** Set `__slow` to milliseconds, and sound devices and controllers take that long to answer. */
const slow = () => new Promise<void>((r) => { const ms = (window as unknown as { __slow?: number }).__slow; if (ms) setTimeout(r, ms); else r(); });
const padOf = (id: string, over: object = {}) => ({ id, index: 0, connected: true, mapping: "standard", axes: [0, 0, 0, 0], timestamp: 1, buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })), played: [] as unknown[], vibrationActuator: { effects: ["dual-rumble", "trigger-rumble"], playEffect(kind: string, o: object) { (window as unknown as { __played: unknown[] }).__played.push([kind, o]); return Promise.resolve("complete"); } }, ...over });
const gamepads: ReturnType<typeof padOf>[] = [], senseHeard = new Set<(e: unknown) => void>(), senseSent: [number, number[]][] = [];
const dualSense = { vendorId: 0x054c, productId: 0x0ce6, productName: "DualSense Wireless Controller", opened: false, collections: [{ usagePage: 1, usage: 5, outputReports: [{ reportId: 2 }], inputReports: [], featureReports: [] }], async open() { await slow(); this.opened = true; }, async close() { this.opened = false; },
  async sendReport(id: number, d: Uint8Array) { senseSent.push([id, [...d]]); }, async receiveFeatureReport() { return new DataView(new ArrayBuffer(41)); }, async sendFeatureReport() {}, addEventListener(_: string, f: (e: unknown) => void) { senseHeard.add(f); }, removeEventListener(_: string, f: (e: unknown) => void) { senseHeard.delete(f); } };
Object.assign(window, { __gamepads: gamepads, __padOf: padOf, __played: [], __sense: { sent: senseSent, device: dualSense, say: (b: number[]) => { for (const f of senseHeard) f({ reportId: 1, data: new DataView(Uint8Array.from(b).buffer) }); } } });
navigator.getGamepads = () => gamepads as never;

// With ?gear also a Stream Deck: the real service (electron/deck/service.ts) drives a pretend deck.
const deckKept: Record<string, Deck> = {}, deckDid: unknown[] = [], deckDrawn: Record<number, string> = {}, deckHeard: Record<string, (...a: unknown[]) => void> = {}; let deckTell: (v: DecksView) => void = () => {}, deckPassword = "", deckHeld = false;
const deckLive = { mic: false, filters: false, record: false, stream: false }, deckObs = { connected: false, error: null as string | null, record: false, stream: false };
const pretendDeck = { on(n: string, f: (...a: unknown[]) => void) { deckHeard[n] = f; }, async setBrightness(n: number) { deckDrawn[-1] = String(n); }, async fillKeyBuffer(i: number, b: Uint8Array) { deckDrawn[i] = new TextDecoder().decode(b); }, async clearKey(i: number) { deckDrawn[i] = ""; }, async resetToLogo() { for (const k in deckDrawn) delete deckDrawn[k]; }, async close() {} };
const deckService = createDeckService({ find: async () => (query.has("gear") ? [{ id: "0080-a", vendorId: 0x0fd9, productId: 0x0080, path: "x" }] : []), open: async () => { if (deckHeld) throw new Error("held"); return pretendDeck as never; }, load: (id) => deckKept[id] ?? null, save: (id, d) => { deckKept[id] = d; }, act: async (a) => { deckDid.push(a); return null; }, pixels: (art) => new TextEncoder().encode(art), live: () => deckLive, changed: () => deckTell(decksNow()), log: () => {} });
const decksNow = (): DecksView => structuredClone({ decks: deckService.view(), obs: { ...deckObs, port: 4455, hasPassword: !!deckPassword } });
const chosen: (string | null)[] = [];
Object.assign(window, { __deck: { did: deckDid, drawn: deckDrawn, kept: deckKept, live: deckLive, chosen, hold: (on: boolean) => { deckHeld = on; }, lights: () => deckService.lights(), press: (index: number) => { deckHeard.down({ type: "button", index }); return deckService.idle(); }, fail: () => { deckHeard.error(new Error("gone")); }, look: () => deckService.refresh() } });

const board = new FakeWooting();
board.active = 1;
board.lag = 2; // acknowledge before the read reflects the write, like some ARM builds
const factory = Array.from({ length: 6 }, () => Array(21).fill(255));
for (const k of WOOTING_60HE_LAYOUT.flat()) factory[k.matrix >> 5][k.matrix & 31] = k.defaultCode;
for (let p = 0; p < 4; p++) {
  board.set(0x27, p, [0x0a, 20, 0x08, 0x80, 0x80, 0x02, 0x10, 0x01, 0x18, 0x00, 0x20, 0xcd, 0x89, 0x01, 0x28, p === board.active && query.has("onlyflag") ? 1 : 0, 0x30, 0x02, 0x38, 0x01, 0x48, 0x00]); // 4.0 mm, RT off, 0.3 mm; the fields a real 60HE sends
  board.set(0x31, p, []);
  board.set(0x3d, p, []);
  board.set(0x34, p, [0x18, 0x00]);
  board.set(0x32, p, [0x0a, 0x03, 0x08, 0xff, 0x01, 0x22, 0x00]);
  // Lilac letters, teal around them, like a board someone has set up.
  const lights = [0, 1, 2, 3, 4, 5].map((r) => Array.from({ length: 21 }, (_, c) => (r > 1 && r < 5 && c > 0 && c < 11 ? 0x9b5f : 0x06d6)));
  board.set(0x23, p, encodeWootingRgbColors(lights.slice(0, 3)));
  board.set(0x24, p, encodeWootingRgbColors(lights.slice(3)));
  const name = [...new TextEncoder().encode(["Main", "FPS", "Work", "Spare"][p])];
  board.set(0x37, p, [0x0a, name.length, ...name]);
}
// Key layers per profile. Selector 0xFFFF reads whichever profile is active right now, a number reads that one.
// Profile 0 differs from the factory layout (Q sends F1), so mixing profiles up is visible.
const layers = [0, 1, 2, 3].map((p) => {
  const main = factory.map((r) => [...r]);
  if (p === 0) main[2][1] = 55;
  return [encodeKeyMapping(main), new Uint8Array(), new Uint8Array(), new Uint8Array()];
});
board.set(0x33, 0, [0x0a, 4, 0x08, 5, 0x10, 10, 0x18, 1]); // dim after 5 min, off after 10, debounce filter on
board.layers = layers;
board.count = query.get("fw") === "old" ? null : 4;
if (query.has("one")) { // as delivered: a single profile, every other slot empty
  board.count = 1; board.active = 0; layers.length = 1;
  for (const key of [...board.store.keys()]) if (!key.endsWith(":0")) board.store.delete(key);
}
(window as unknown as { __layers: typeof layers }).__layers = layers;
(window as unknown as { __board: FakeWooting }).__board = board;

type Listener = (e: { reportId: number; data: DataView }) => void;
const listeners: Listener[] = [];
const ok = (cmd: number, payload: number[]) => Uint8Array.from([0xd1, 0xda, cmd, 0x88, ...payload]);

async function answer(cmd: number, param: number): Promise<Uint8Array> {
  const slot = param & 0xff;
  switch (cmd) {
    case 0x01: return ok(cmd, [0x03, 0x00, 2, 14, 2]);
    case 0x03: { const serial = [...new TextEncoder().encode("A03B2417W0042H1337")]; return ok(cmd, [serial.length, 0, ...serial]); }
    case 0x37: {
      if (slot >= 4) return ok(cmd, [0, 0]);
      return (await board.query(cmd, slot))!;
    }
    case 0x21: return ok(cmd, [0, 0]);
    case 0x08: case 0x35: case 0x2a: await board.save(cmd, slot); return ok(cmd, [0, 0]);
  }
  return (await board.query(cmd, param)) ?? Uint8Array.from([0xd1, 0xda, cmd, 0x66, 0, 0]);
}

const device = {
  vendorId: 0x31e3, productId: parseInt(query.get("pid") ?? "1310", 16), productName: "Wooting 60HE (ARM)", opened: false,
  collections: [{ usagePage: 0xff55, usage: 1, featureReports: [{ reportId: 1 }], outputReports: [], inputReports: [], children: [] }],
  async open() { this.opened = true; },
  async close() { this.opened = false; },
  addEventListener(type: string, fn: Listener) { if (type === "inputreport") listeners.push(fn); },
  removeEventListener(_t: string, fn: Listener) { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); },
  async sendFeatureReport(_id: number, data: BufferSource) {
    if (!this.opened) throw new DOMException("The device must be opened first.", "InvalidStateError"); // as WebHID does
    const b = new Uint8Array(data as ArrayBuffer);
    const param = b[3] | (b[4] << 8) | (b[5] << 16) | (b[6] << 24);
    const reply = await answer(b[2], param >>> 0);
    if (reply) setTimeout(() => { for (const fn of [...listeners]) fn({ reportId: 3, data: new DataView(reply.buffer) }); }, 2);
  },
  async sendReport(reportId: number, data: BufferSource) {
    if (!this.opened) throw new DOMException("The device must be opened first.", "InvalidStateError");
    const b = new Uint8Array(data as ArrayBuffer);
    await board.output({ reportId, data: b });
  },
  async receiveFeatureReport() { return new DataView(new ArrayBuffer(8)); },
};

// The live key stream (usage page 0xFF53) is an interface of its own.
const analogListeners: Listener[] = [];
const analog = {
  ...device, opened: false, collections: [{ ...device.collections[0], usagePage: 0xff53 }],
  addEventListener(type: string, fn: Listener) { if (type === "inputreport") analogListeners.push(fn); },
  removeEventListener(_t: string, fn: Listener) { const i = analogListeners.indexOf(fn); if (i >= 0) analogListeners.splice(i, 1); },
};
/** Holds keys at a depth: {matrix: mm}. The board reports a key actuated from 1.5 mm in this simulation. */
(window as unknown as { __press: (keys: Record<number, number>) => void }).__press = (keys) => {
  const bytes = new Uint8Array(64);
  Object.entries(keys).forEach(([m, mm], i) => { const v = Math.round((mm / 4) * 1023); bytes.set([Number(m), 4, (mm >= 1.5 ? 1 : 0) | ((v & 3) << 6), v >> 2], i * 4); });
  if (analog.opened) for (const fn of [...analogListeners]) fn({ reportId: 0, data: new DataView(bytes.buffer) });
};
(window as unknown as { __stream: () => boolean }).__stream = () => analog.opened && analogListeners.length > 0;
const hidInterface = (vendorId: number, productId: number, usage: number, manufacturer: string, product: string, n = 0) => ({ vendorId, productId, usagePage: 1, usage, manufacturer, product, interface: n });
// Photos: pictures drawn here stand in for the makers' ones. Real ones are used for screenshots when they were
// put next to the page (photos/*.png); they are never part of the project.
const own = new Map<string, string>(), photoCalls: { name: string; color?: string }[] = [];
(window as unknown as { __photos: unknown }).__photos = photoCalls;
const paint = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => { const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d")!); return c.toDataURL("image/png"); };
const file = async (name: string) => { const i = new Image(); i.src = `./photos/${name}.png`; try { await i.decode(); } catch { return null; } return paint(i.naturalWidth, i.naturalHeight, (g) => g.drawImage(i, 0, 0)); };
// The program's own settings, kept the way the desktop shell keeps them.
const appSettings = { openAtLogin: false, startHidden: false, closeToTray: false, tellUpdates: query.has("tell"), blockedByWindows: false };
const asked: unknown[] = [];
let progress: (percent: number) => void = () => {};
const calls: string[] = [];
Object.assign(window, { __app: appSettings, __saved: asked, __calls: calls });
window.hub = {
  settings: async () => ({ ...appSettings }),
  saveSettings: async (change) => { asked.push(change); const { ground: _, ...rest } = change; Object.assign(appSettings, rest); return { ...appSettings }; },
  checkUpdate: async () => { await new Promise((r) => setTimeout(r, 60)); return query.has("update") ? { state: "available", version: "9.9.9", notes: "- Something new" } : { state: "current" }; },
  installUpdate: async () => { for (const p of [10, 60, 100]) { progress(p); await new Promise((r) => setTimeout(r, 60)); } return "The download arrived damaged, so it was not started. Try again."; },
  onUpdateProgress: (run) => { progress = run; },
  idleSeconds: async () => (window as unknown as { __idle?: number }).__idle ?? 0,
  onDevicesChanged: (run) => { devicesChanged = run; },
  onFinish: (run) => { Object.assign(window, { __finish: run }); },
  photo: async (q) => {
    photoCalls.push({ name: q.name, color: q.color });
    const mine = own.get(q.name);
    if (mine) return { src: mine, site: "", colors: [], color: null, own: true };
    if (query.has("nophotos")) return null;
    if (/60HE/.test(q.name)) return { src: (query.has("real") ? await file("kb") : null) ?? paint(1280, 720, (g) => { g.fillStyle = "#222"; g.fillRect(85, 172, 1089, 417.5); }), site: "wooting.io", colors: [], color: null, own: false };
    if (/Lycan/i.test(q.name)) { const violet = q.color !== "Black"; /* the shop shows violet first */ return { src: (query.has("real") ? await file(violet ? "violet" : "mouse") : null) ?? paint(600, 600, (g) => { g.fillStyle = violet ? "#a060d0" : "#333"; g.beginPath(); g.ellipse(300, 300, 74, 140, 0, 0, 7); g.fill(); }), site: "shop.g-wolves.com", colors: ["Black", "Violet"], color: violet ? "Violet" : "Black", own: false }; }
    if (/DeathAdder/.test(q.name)) return { src: paint(600, 315, (g) => { const s = g.createLinearGradient(0, 0, 600, 315); s.addColorStop(0, "#063"); s.addColorStop(1, "#000"); g.fillStyle = s; g.fillRect(0, 0, 600, 315); }), site: "www.razer.com", colors: [], color: null, own: false };
    return null;
  },
  setPhoto: async (q, data) => { if ((window as unknown as { __break?: boolean }).__break) throw new Error("something nobody caught"); if (data) own.set(q.name, data); else own.delete(q.name); return true; },
  updateNotice: async () => (appSettings.tellUpdates && query.has("update") ? "9.9.9" : null),
  backup: {
    save: async () => { calls.push("backup-save"); return { file: "Peripheral Hub backup 2026-12-23.json" }; },
    open: async () => (query.has("badbackup") ? { error: "That is not a backup of this hub, or it is damaged. Nothing was changed." } : { at: Date.UTC(2026, 11, 20, 12), profiles: 3, decks: 1, cameras: 0, photos: 2 }),
    apply: async () => { calls.push("backup-apply"); return null; },
  },
  profiles: (() => { let all: { id: string; name: string; savedAt: number; auto?: string; profile: { name: string } }[] = []; const list = () => all.map(({ profile: _, ...p }) => p).reverse();
    return { list: async () => list(), get: async (id: string) => all.find((p) => p.id === id)?.profile ?? null,
      keep: async (profile: unknown, why: string) => { const p = JSON.parse(JSON.stringify(profile)) as { name: string }; all = [...all, { id: `k${all.length}${Date.now()}`, name: p.name, savedAt: Date.now(), auto: why, profile: p }]; return list(); }, remove: async (id: string) => { all = all.filter((p) => p.id !== id); return list(); },
      save: async (profile: unknown, over?: string) => { const p = JSON.parse(JSON.stringify(profile)) as { name: string }, e = { id: over ?? `s${all.length}${Date.now()}`, name: p.name, savedAt: Date.now(), profile: p }; all = [...all.filter((x) => x.id !== over), e]; return list(); } }; })(),
  sound: {
    list: async () => structuredClone(ends),
    formats: async (_id, channels) => (await slow(), [44100, 48000].flatMap((rate) => [16, 24].map((bits) => ({ rate, bits, channels, float: false })))),
    change: async (id, change) => {
      soundCalls.push({ id, change }); const d = ends.find((e) => e.id === id); if (!d) return { devices: structuredClone(ends), error: "That device is not plugged in any more." };
      if ("channel" in change) d.channels[change.channel] = change.volume; else if ("volume" in change) { d.volume = change.volume; d.channels = d.channels.map(() => change.volume); d.db = change.volume ? 20 * Math.log10(change.volume) : -96; }
      if ("muted" in change) d.muted = change.muted; if ("enhancements" in change) d.enhancements = change.enhancements; if ("format" in change) d.format = change.format;
      if ("isDefault" in change) for (const e of ends) if (e.flow === d.flow) e.isDefault = e === d; if ("isDefaultForCalls" in change) for (const e of ends) if (e.flow === d.flow) e.isDefaultForCalls = e === d;
      return { devices: structuredClone(ends), error: null };
    },
  },
  filters: { get: async () => structuredClone(filterState), set: async (c) => { filterState = { ...filterState, ...structuredClone(c) }; if (!filterState.filters.on) filterState.state = null; else if (!filterState.state) { filterState.state = { state: "starting" }; setTimeout(() => { filterState.state = { state: "running" }; tellState(filterState.state); }, 300); } return structuredClone(filterState); }, onState: (run) => { tellState = run; }, onMeters: (run) => { tellMeters = run; } },
  decks: { list: async () => { await deckService.refresh(); return decksNow(); }, set: (id, d) => deckService.set(id, d), show: (id, p) => deckService.show(id, p), press: (id, k) => deckService.press(id, k), choose: async () => chosen.shift() ?? null, onChanged: (run) => { deckTell = run; },
    setObs: async (c) => { if (c.port !== undefined) (window as unknown as { __deck: { port?: number } }).__deck.port = c.port; if (c.password !== undefined) deckPassword = c.password; Object.assign(deckObs, deckPassword === "geheim42" ? { connected: true, error: null } : { connected: false, error: "OBS did not accept the password." }); deckTell(decksNow()); }, obsLists: async () => ({ scenes: ["Game", "Be right back"], inputs: ["Mic/Aux"] }) },
  cameras: { list: async () => (query.has("gear") ? [{ name: "HD Pro Webcam C920", usb: { vendorId: 0x046d, productId: 0x082d } }] : []), get: async () => structuredClone(keptCameras), set: async (name, v) => { if (v) keptCameras[name] = v; else delete keptCameras[name]; } },
  latestWootingFirmware: async () => ({ firmware: "2.14.0", wootility: "5.4.2", url: "https://wooting.io/wootility/changelogs/5.4.2", error: null }) as never,
  listDevices: async () => query.has("only") ? [] : [
    hidInterface(0x31e3, 0x1310, 6, "Wooting", "Wooting 60HE (ARM)"), hidInterface(0x33e4, 0x4719, 2, "G-Wolves", "Lycan"),
    hidInterface(0x1532, 0x00b7, 2, "Razer", "Razer DeathAdder V3 Pro"), hidInterface(0x3434, 0x0b10, 6, "Keychron", "Keychron Q1 HE"),
    ...(query.has("gear") ? [hidInterface(0x0fd9, 0x0080, 1, "Elgato", "Stream Deck MK.2"), hidInterface(0x045e, 0x0b13, 5, "", "Xbox Wireless Controller"), hidInterface(0x054c, 0x0ce6, 5, "Sony", "DualSense Wireless Controller")] : []),
  ],
};

Object.defineProperty(navigator, "hid", {
  configurable: true,
  value: {
    getDevices: async () => (query.has("brands") ? [] : plugged ? (query.has("digital") ? [device, mouse] : [analog, device, mouse]) : [mouse]).concat(cable ? [cable] as never : []).concat(query.has("nosound") ? [] : [headset] as never).concat(query.has("gear") ? [dualSense] as never : []),
    addEventListener(type: string, fn: () => void) { plugEvents[type] = fn; },
    requestDevice: async () => [device],
  },
});
let plugged = true;
const plugEvents: Record<string, () => void> = {};
/** Pulls the keyboard's cable, or puts it back. */
(window as unknown as { __plug: (on: boolean) => void }).__plug = (on) => {
  plugged = on;
  if (!on) device.opened = analog.opened = false;
  plugEvents[on ? "connect" : "disconnect"]?.();
};
