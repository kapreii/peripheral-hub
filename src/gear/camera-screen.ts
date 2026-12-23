// Everything the camera screen does. The camera is only opened by a press on its button, and let go of with the screen.
import { cameraControls, cameraFrom, constraintFor, modesOf, sizesOf, type CameraControl, type CameraMode, type Capabilities, type Range, type Settings } from "./cameras.ts";

type Usb = { vendorId: number; productId: number } | null;
export interface Camera { id: string; name: string; usb: Usb; /** Which one, when several of the same model are plugged in. */ nth: number }
export type CameraValues = Record<string, number | string>;
/** Settings of cameras, kept in the hub by the camera's name. */
export interface CameraBridge { /** What Windows has, without waking the browser's own camera processes. */ list(): Promise<{ name: string; usb: Usb }[]>; get(): Promise<Record<string, CameraValues>>; set(name: string, values: CameraValues | null): Promise<void> }
export interface CameraView {
  camera: Camera; state: "closed" | "opening" | "open"; error: string | null;
  controls: CameraControl[]; modes: CameraMode[]; sizes: [number, number][]; rates: number[];
  /** What it delivers right now. */ width: number; height: number; rate: number;
  mirror: boolean; /** Something differs from when it was opened. */ changed: boolean; /** The hub keeps settings for it. */ kept: boolean;
}
interface Parts { media?: MediaDevices; bridge?: CameraBridge; root: HTMLElement; draw(): void; say(text: string): void; problem(text: string): void; log(text: string): void; wait?(ms: number): Promise<void> }

const hex4 = (n: number) => n.toString(16).padStart(4, "0"), usbId = (u: Usb) => (u ? `${hex4(u.vendorId)}:${hex4(u.productId)}` : "");
export function camerasFrom(found: readonly { name: string; usb: Usb }[]): Camera[] {
  const count = new Map<string, number>();
  return found.filter((c) => c.usb || !cameraFrom(c.name).virtual).map(({ name, usb }) => { const id = `${name}|${usbId(usb)}`, nth = count.get(id) ?? 0; count.set(id, nth + 1); return { id: nth ? `${id}|${nth + 1}` : id, name, usb, nth }; });
}
/** The same camera as the browser numbers it. */
function browserCamera(c: Camera, all: readonly MediaDeviceInfo[]): string | null {
  const seen = all.filter((d) => d.kind === "videoinput" && d.deviceId).map((d) => ({ id: d.deviceId, ...cameraFrom(d.label) })), usb = usbId(c.usb);
  const same = seen.filter((d) => d.name === c.name && usbId(d.usb) === usb), alike = same.length ? same : usb ? seen.filter((d) => usbId(d.usb) === usb) : seen.filter((d) => d.name === c.name);
  return (alike[c.nth] ?? alike[0])?.id ?? null;
}

const WHY: Record<string, string> = {
  NotAllowedError: "Windows doesn't let programs use the camera. Turn it on in Windows Settings > Privacy & security > Camera.",
  NotReadableError: "Another program is using the camera. Close it there and try again.",
  NotFoundError: "The camera isn't plugged in any more.", OverconstrainedError: "The camera isn't plugged in any more.",
};
const RATES = [120, 60, 30, 24, 15];

export function createCameraScreen({ media, bridge, root, draw, say, problem, log, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }: Parts) {
  let cameras: Camera[] = [], view: CameraView | null = null, track: MediaStreamTrack | null = null, atOpen: CameraValues = {}, turn = 0, busy: Promise<unknown> = Promise.resolve();
  let video: HTMLVideoElement | null = null; // one for as long as the camera is open: a new one would go black at every drawing
  const caps = () => (track?.getCapabilities?.() ?? {}) as Capabilities, now = () => (track?.getSettings() ?? {}) as Settings;
  /** The settings that can be put back: switches first, because they decide whether the values are taken. */
  const values = (): CameraValues => { const c = caps(), s = now(); return Object.fromEntries([...modesOf(c, s).map((m) => m.id), ...cameraControls(c, s).map((x) => x.id)].flatMap((id) => (s[id] === undefined ? [] : [[id, s[id]!]]))); };

  async function refresh() {
    const next = camerasFrom(await bridge?.list().catch(() => []) ?? []);
    if (JSON.stringify(next) === JSON.stringify(cameras)) return; cameras = next; draw();
  }
  function look() {
    if (!view || !track) return; const c = caps(), s = now(), rate = c.frameRate as Range | undefined;
    Object.assign(view, { controls: cameraControls(c, s), modes: modesOf(c, s), sizes: sizesOf(c), rates: rate ? RATES.filter((r) => r <= Math.round(rate.max)) : [], width: Number(s.width ?? 0), height: Number(s.height ?? 0), rate: Math.round(Number(s.frameRate ?? 0)), changed: JSON.stringify(values()) !== JSON.stringify(atOpen) });
  }
  async function open(id: string) {
    const camera = cameras.find((c) => c.id === id); if (!camera) return; stop(); const mine = ++turn;
    view = { camera, state: "closed", error: null, controls: [], modes: [], sizes: [], rates: [], width: 0, height: 0, rate: 0, mirror: true, changed: false, kept: false }; draw();
    const kept = await bridge?.get().catch(() => ({})) ?? {}; if (mine === turn && view && Object.hasOwn(kept, camera.name)) { view.kept = true; draw(); }
  }
  function stop() { turn++; track?.stop(); track = null; if (video) { video.srcObject = null; video = null; } }
  function close() { stop(); view = null; }
  async function start() {
    const v = view; if (!v || !media) return; stop(); const mine = turn; Object.assign(v, { state: "opening", error: null }); draw();
    try {
      const id = browserCamera(v.camera, await media.enumerateDevices()); if (!id) throw Object.assign(new Error("not found"), { name: "NotFoundError" });
      // Asking for zoom, pan and tilt is what makes a browser hand them out at all.
      const stream = await media.getUserMedia({ video: { deviceId: { exact: id }, width: { ideal: 1280 }, height: { ideal: 720 }, pan: true, tilt: true, zoom: true } as MediaTrackConstraints });
      if (mine !== turn || view !== v) return stream.getTracks().forEach((t) => t.stop());
      track = stream.getVideoTracks()[0]; const t = track;
      t.onended = () => { if (track !== t || view !== v) return; stop(); Object.assign(v, { state: "closed", error: "The picture stopped. Was the camera unplugged?", controls: [], modes: [] }); draw(); };
      video = document.createElement("video"); Object.assign(video, { muted: true, playsInline: true, autoplay: true }); video.srcObject = stream;
      atOpen = values(); v.state = "open"; look(); draw();
    } catch (e) { if (mine !== turn || view !== v) return; log(`camera: ${(e as Error).name}`); Object.assign(v, { state: "closed", error: WHY[(e as Error).name] ?? "The camera could not be opened. Unplug it, plug it in again and try once more." }); draw(); }
  }

  /** One after the other, each looked up afterwards: many cameras say yes and keep their own value. */
  const queue = <T>(run: () => Promise<T>): Promise<T> => { const next = busy.then(run, run); busy = next.catch(() => {}); return next; };
  async function put(id: string, value: number | boolean): Promise<boolean> {
    const t = track, c = caps(), want = t && constraintFor(c, id, value); if (!t || !want) return false; const goal = (want.advanced![0] as Record<string, unknown>)[id], step = typeof goal === "number" ? (c[id] as Range).step || 0 : 0;
    try { await t.applyConstraints(want); } catch (e) { log(`camera: ${id}: ${(e as Error).message}`); return false; }
    for (let i = 0; i < 12; i++) { const got = now()[id]; if (typeof goal === "number" ? Math.abs(Number(got) - goal) <= step * 1.01 + 1e-6 : got === goal) return true; await wait(80); }
    return false;
  }
  const change = (id: string, value: number | boolean) => queue(async () => { const ok = await put(id, value); look(); if (!ok && track) problem("The camera did not take that change and keeps its own value."); else draw(); });
  const all = (set: CameraValues) => queue(async () => {
    const c = caps(), modes = new Set(modesOf(c, now()).map((m) => m.id)), entries = Object.entries(set).sort(([a], [b]) => Number(modes.has(b)) - Number(modes.has(a))); let missed = 0;
    for (const [id, value] of entries) {
      if (modes.has(id)) { if (!(await put(id, value === "continuous"))) missed++; continue; }
      if (typeof value !== "number" || cameraControls(caps(), now()).find((x) => x.id === id)?.locked) continue; // the camera sets it by itself
      if (!(await put(id, value))) missed++;
    }
    look(); draw(); return missed;
  });
  const told = (missed: number, done: string) => (missed ? problem(`The camera did not take ${missed === 1 ? "one of the settings" : `${missed} of the settings`}.`) : say(done));
  const format = (want: MediaTrackConstraints) => queue(async () => { try { await track?.applyConstraints(want); } catch (e) { log(`camera: ${(e as Error).message}`); return problem("The camera can't do that size and speed together."); } await wait(150); look(); draw(); });

  let live: ReturnType<typeof setTimeout> | null = null, waiting: [string, number] | null = null;
  return {
    get cameras() { return cameras; }, get view() { return view; }, refresh, open, close,
    /** Puts the running picture into the page after it was drawn. */
    attach() { const slot = root.querySelector("[data-camera-slot]"); if (slot && video) { slot.append(video); video.toggleAttribute("data-mirror", !!view?.mirror); void video.play().catch(() => {}); } },
    /** While a slider is being moved the picture follows; the page is only drawn when it is let go. */
    preview(el: HTMLInputElement) { if (el.dataset.edit !== "cam-set" || !el.dataset.id || el.value === "") return; waiting = [el.dataset.id, Number(el.value)]; live ??= setTimeout(() => { live = null; const w = waiting; waiting = null; const c = w && track && constraintFor(caps(), w[0], w[1]); if (c) void track!.applyConstraints(c).catch(() => {}); }, 60); },
    async click(action: string, _d: DOMStringMap): Promise<boolean> {
      const v = view; if (!action.startsWith("cam-")) return false; if (!v) return true;
      switch (action) {
        case "cam-start": await start(); break;
        case "cam-stop": stop(); v.state = "closed"; draw(); break;
        case "cam-undo": told(await all(atOpen), "Everything is as it was when you opened the camera."); break;
        case "cam-keep": await bridge?.set(v.camera.name, values()); v.kept = true; say("Kept in the hub."); break;
        case "cam-mine": { const mine = (await bridge?.get())?.[v.camera.name]; if (mine) told(await all(mine), "Your settings are back."); break; }
        case "cam-forget": await bridge?.set(v.camera.name, null); v.kept = false; say("The hub forgot them."); break;
      }
      return true;
    },
    async change(edit: string, el: HTMLInputElement | HTMLSelectElement): Promise<boolean> {
      const v = view; if (!edit.startsWith("cam-")) return false; if (!v) return true; if (live) { clearTimeout(live); live = null; waiting = null; }
      const id = el.dataset.id ?? "", on = (el as HTMLInputElement).checked;
      switch (edit) {
        case "cam-set": { const n = Number(el.value || NaN); if (Number.isFinite(n)) await change(id, n); break; }
        case "cam-mode": await change(id, on); break;
        case "cam-mirror": v.mirror = on; draw(); break;
        case "cam-size": { const [w, h] = el.value.split("x").map(Number); if (w && h) await format({ width: { ideal: w }, height: { ideal: h }, frameRate: { ideal: v.rate || 30 } }); break; }
        case "cam-rate": { const r = Number(el.value); if (r) await format({ width: { ideal: v.width }, height: { ideal: v.height }, frameRate: { ideal: r } }); break; }
      }
      return true;
    },
  };
}
export type CameraScreen = ReturnType<typeof createCameraScreen>;
