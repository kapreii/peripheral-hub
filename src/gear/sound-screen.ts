// Everything the sound screens do: reads Windows' list, sends changes, talks to the headset, runs the live level and the
// test recording, and keeps the voice filters' settings.
import type { SoundAnswer } from "../../electron/sound/service.ts";
import type { SoundDevice, SoundChange } from "../../electron/sound/windows-sound.ts";
import type { SoundFormat } from "../../electron/sound/formats.ts";
import type { SoundSettings } from "../../electron/app-settings.ts";
import type { EngineState } from "../engine.ts";
import type { Player, Rig } from "../sound/rig.ts";
import { filtersFrom, OFF, PRESETS, type Filters, type Meters } from "../sound/chain.ts";
import { CloudAlpha, isCloudAlpha, type CloudAlphaChange, type CloudAlphaState } from "../drivers/hyperx/cloud-alpha.ts";
import { batteryText, type SoundView } from "../ui/sound-view.ts";
import { headsetAside } from "../ui/view.ts";
import { gearFrom, type SoundGear } from "./catalog.ts";

export interface SoundBridge { list(): Promise<SoundDevice[]>; /** Why the list is empty. */ trouble?(): Promise<string | null>; /** Notices that Windows allows the microphone now. */ unblock?(): Promise<boolean>; change(id: string, change: SoundChange): Promise<SoundAnswer>; formats(id: string, channels: number): Promise<SoundFormat[]> }
export type FiltersView = SoundSettings & { state: EngineState | null };
export interface FiltersBridge { get(): Promise<FiltersView>; set(change: Partial<SoundSettings>): Promise<FiltersView>; onState(run: (s: EngineState | null) => void): void; onMeters(run: (m: Meters) => void): void }
interface Parts { sound?: SoundBridge; filters?: FiltersBridge; root: HTMLElement; draw(): void; say(text: string): void; problem(text: string): void; isOpen(): boolean; log(text: string): void }

export type HeadsetNow = { on: boolean; battery: { percent: number; charging: boolean } | null };
const IDLE: SoundView["test"] = { state: "idle", left: 0, withFilters: true, error: null };
/** Decibels to a share of the bar: -60 dB is empty. */
export const fill = (db: number) => Math.round(Math.min(1, Math.max(0, (db + 60) / 60)) * 1000) / 10;

export function createSoundScreen({ sound, filters, root, draw, say, problem, isOpen, log }: Parts) {
  let gear: SoundGear[] = [], view: SoundView | null = null, seen = "", dongle: HIDDevice | null = null, client: CloudAlpha | null = null, deaf: (() => void) | null = null;
  let rig: Rig | null = null, player: Player | null = null, raw: Float32Array | null = null, turn = 0;
  const headsetNow = new Map<string, HeadsetNow>();
  let changing = 0; // changes to the headset under way
  const rigs = () => import("../sound/rig.ts"); // only when something is listened to
  const find = (id: string) => gear.flatMap((g) => [...g.mics, ...g.outs]).find((d) => d.id === id);

  function use(devices: SoundDevice[]): boolean {
    const now = JSON.stringify(devices); if (now === seen) return false;
    seen = now; gear = gearFrom(devices);
    if (view) { const g = gear.find((x) => x.id === view!.gear.id); if (g) Object.assign(view, { gear: g, cables: cables() }); }
    return true;
  }
  const cables = () => gear.filter((g) => g.kind === "virtual").flatMap((g) => g.outs);
  async function refresh(): Promise<void> {
    if (!sound) return;
    if (use(await sound.list().catch(() => []))) draw();
    if (!gear.length) { const why = await sound.trouble?.().catch(() => null); if (why) log(`sound: ${why}`); }
    await findHeadset();
  }

  // ---- the headset's own settings, through its dongle
  async function findHeadset() {
    const d = (await navigator.hid?.getDevices().catch(() => []))?.find(isCloudAlpha) ?? null;
    if (d === dongle) return; deaf?.(); deaf = null; dongle = d; client = d ? new CloudAlpha(d) : null;
    if (!client) { headsetNow.clear(); if (view) view.headset = null; return draw(); }
    await readBattery();
    deaf = await client.listen((n) => {
      const g = headsetGear(); if (!g) return; const now = headsetNow.get(g.id);
      if ("percent" in n && now?.battery) return show(g, { ...now, battery: { ...now.battery, percent: n.percent } });
      if ("charging" in n && now?.battery) return show(g, { ...now, battery: { ...now.battery, charging: n.charging } });
      if (view?.gear.id === g.id) { if (!changing) void readHeadset(); } else if ("on" in n) void readBattery();
    }).catch(() => null);
  }
  const headsetGear = () => dongle && (gear.find((g) => g.usb?.vendorId === dongle!.vendorId && g.usb.productId === dongle!.productId) ?? null);
  /** Puts a new battery level on the page without drawing it again. */
  function show(g: SoundGear, now: HeadsetNow) {
    const before = headsetNow.get(g.id); if (JSON.stringify(before) === JSON.stringify(now)) return;
    headsetNow.set(g.id, now); if (view?.headset?.state === "on" && now.battery) view.headset.now.battery = now.battery;
    const places = root.querySelectorAll("[data-headset-battery]"); if (!now.battery || !before?.battery || !places.length) return draw();
    places.forEach((p) => { p.outerHTML = batteryText(now.battery!); }); root.querySelectorAll("[data-headset-aside]").forEach((a) => { a.innerHTML = headsetAside(now.battery!); });
  }
  async function readBattery() {
    const g = headsetGear(); if (!client || !g) return;
    const battery = await client.readBattery().catch((e: Error) => { log(`headset: ${e.message}`); return undefined; }); if (battery !== undefined) show(g, { on: battery !== null, battery });
  }
  async function readHeadset(change?: CloudAlphaChange) {
    const v = view, g = headsetGear(); if (!client || !v || !g) return;
    // Some headsets take seconds to follow a change. What they report meanwhile is read at the end anyway.
    if (change) changing++; const slow = change && setTimeout(() => say("Waiting for the headset…"), 800);
    if (change && v.headset?.state === "on") v.headset = { state: "on", now: { ...v.headset.now, ...change } }; // what was picked stays on the page while it waits
    try {
      const now = await (change ? client.set(change) : client.read());
      v.headset = now.on ? { state: "on", now } : { state: "off" }; headsetNow.set(g.id, { on: now.on, battery: now.on ? now.battery : null });
      if (change) say("Saved to the headset.");
    } catch (e) { log(`headset: ${(e as Error).message}${change ? ` (${client?.trace() ?? ""})` : ""}`); if (change) { problem((e as Error).message); return void readHeadset(); } v.headset = { state: "error", error: (e as Error).message }; }
    finally { if (change) { changing--; clearTimeout(slow); } }
    if (view === v) draw();
  }

  // ---- one screen
  async function open(id: string) {
    const g = gear.find((x) => x.id === id); if (!g) return; await quiet();
    const saved = await filters?.get().catch(() => null) ?? { filters: OFF, mic: null, out: null, state: null };
    view = { gear: g, formats: {}, headset: dongle && headsetGear()?.id === g.id ? { state: "reading" } : null, listening: null, filters: saved, cables: cables(), test: { ...IDLE } };
    draw(); if (view.headset) void readHeadset();
    void (async () => { for (const d of [...g.mics, ...g.outs]) { const list = await sound?.formats(d.id, d.format?.channels ?? 2).catch(() => []) ?? []; if (view?.gear.id === id && list.length) { view.formats[d.id] = list; if (isOpen()) draw(); } } })();
  }
  async function quiet() { turn++; const [r, p] = [rig, player]; rig = null; player = null; if (view) { view.listening = null; view.test = { ...IDLE }; } await Promise.all([r?.stop(), p?.stop()]); }
  function close() { void quiet(); raw = null; view = null; }

  async function change(id: string, c: SoundChange, done?: string) {
    if (!sound) return; const a = await sound.change(id, c); use(a.devices);
    if (a.error) problem(a.error); else if (done) say(done); else draw();
  }
  const bar = (id: string, m: number) => { const e = root.querySelector<HTMLElement>(`[data-meter="${CSS.escape(id)}"]`); if (e) { e.style.setProperty("--level", String(fill(m) / 100)); e.toggleAttribute("data-hot", m > -3); } };
  async function listen(id: string) {
    const again = view?.listening === id; await quiet(); if (again || !view) return draw();
    const d = find(id); if (!d) return; const mine = ++turn; view.listening = id; draw();
    try { const r = await (await rigs()).Rig.start({ mic: d, out: null, filters: OFF, onMeters: (m) => bar(id, m.input), onEnd: (why) => { void quiet().then(draw); problem(why); } }); if (mine !== turn) return void r.stop(); rig = r; }
    catch (e) { if (mine === turn) { if (view) view.listening = null; problem((e as Error).message); } }
  }

  // ---- filters
  const saveFilters = async (c: Partial<SoundSettings>) => { const v = view; if (!v) return; if (filters) { const state = v.filters.state, now = await filters.set(c); now.state ??= state && now.filters.on ? state : null; v.filters = now; } else Object.assign(v.filters, c); if (player && raw) void rehear(); };
  async function rehear() {
    const v = view, r = raw; if (!v || !r) return; const mine = ++turn, m = await rigs(), done = await m.filtered(r, v.filters.filters); if (mine !== turn || !player) return;
    const old = player, next = await m.Player.start(r, done, null, v.test.withFilters); player = next; await old.stop();
  }
  async function test() {
    const v = view, mic = v?.gear.mics[0]; if (!v || !mic) return; await quiet(); const mine = ++turn; const set = (t: Partial<SoundView["test"]>) => { v.test = { ...v.test, ...t }; if (view === v) draw(); };
    set({ state: "recording", left: 6, error: null, withFilters: true });
    try {
      const m = await rigs(), r = await m.Rig.start({ mic, out: null, filters: OFF }); if (mine !== turn) return void r.stop(); rig = r;
      raw = await r.record(6, (left) => set({ left })); if (mine !== turn) return; rig = null; await r.stop(); set({ state: "working" });
      if (raw.every((x) => Math.abs(x) < 1e-5)) throw new Error("The recording is completely silent. Is the microphone muted, or its mute button pressed?");
      const p = await m.Player.start(raw, await m.filtered(raw, v.filters.filters), null, true); if (mine !== turn) return void p.stop(); player = p; set({ state: "playing" });
    } catch (e) { if (mine === turn) set({ state: "idle", error: (e as Error).message }); }
  }
  const withPart = (path: string, value: unknown): Filters => { const f = structuredClone(view!.filters.filters) as unknown as Record<string, never>, keys = path.split("."); let at = f; for (const k of keys.slice(0, -1)) at = at[k]; (at as Record<string, unknown>)[keys.at(-1)!] = value; return filtersFrom(f); };

  filters?.onState((s) => { if (view) { view.filters.state = s; if (isOpen()) draw(); } });
  filters?.onMeters((m) => { bar("filter-in", m.input); bar("filter-out", m.output); });

  return {
    get gear() { return gear.filter((g) => g.kind !== "virtual"); }, get view() { return view; }, headset: (id: string) => headsetNow.get(id) ?? null,
    refresh, open, close, readBattery, get headsetTrace() { return client?.trace() ?? ""; },
    /** Windows' own settings may have changed meanwhile. */ async follow() { if (sound && use(await sound.list().catch(() => []))) draw(); },
    async click(action: string, d: DOMStringMap): Promise<boolean> {
      const id = d.id ?? "", v = view;
      switch (action) {
        case "snd-listen": await listen(id); return true;
        case "snd-tone": { const out = find(id); if (out) try { await (await rigs()).testTone(out, d.side as "left"); } catch (e) { problem((e as Error).message); } return true; }
        case "snd-default": await change(id, { isDefault: true }, "Windows uses it for everything but calls now."); return true;
        case "snd-calls": await change(id, { isDefaultForCalls: true }, "Windows uses it for calls now."); return true;
        case "snd-headset": if (v) { v.headset = { state: "reading" }; draw(); await readHeadset(); } return true;
        case "flt-preset": { const p = PRESETS.find((x) => x.id === d.preset); if (p && v) { await saveFilters({ filters: { ...p.filters, on: v.filters.filters.on } }); draw(); } return true; }
        case "flt-test": await test(); return true;
        case "flt-hear": if (v && player) { v.test.withFilters = !!d.with; player.use(!!d.with); draw(); } return true;
        case "flt-stop": await quiet(); draw(); return true;
      }
      return false;
    },
    async change(edit: string, el: HTMLInputElement | HTMLSelectElement): Promise<boolean> {
      const v = view, id = el.dataset.id ?? "", on = (el as HTMLInputElement).checked, n = Number(el.value || NaN); if (!/^(snd|hs|flt)-/.test(edit)) return false; if (!v) return true;
      const share = () => { if (n >= 0 && n <= 100) return n / 100; problem("Type a number from 0 to 100."); return null; };
      switch (edit) {
        case "snd-volume": { const s = share(); if (s !== null) await change(id, { volume: s }); return true; }
        case "snd-channel": { const s = share(); if (s !== null) await change(id, { channel: Number(el.dataset.channel), volume: s }); return true; }
        case "snd-muted": await change(id, { muted: on }); return true;
        case "snd-enhancements": await change(id, { enhancements: on }, on ? "Windows' sound effects are on." : "Windows' sound effects are off."); return true;
        case "snd-format": { const f = v.formats[id]?.find((x) => `${x.rate}/${x.bits}` === el.value); if (f) await change(id, { format: f }, "The quality is changed. Programs that use this device may need a restart."); return true; }
        case "flt-master": { const mic = v.gear.mics[0]; await saveFilters({ filters: { ...v.filters.filters, on }, mic: mic ? { part: mic.part, device: mic.device } : null }); draw(); return true; }
        case "flt-out": { const c = v.cables.find((x) => x.id === el.value); if (c) { await saveFilters({ out: { part: c.part, device: c.device } }); draw(); } return true; }
        case "flt-on": await saveFilters({ filters: withPart(`${el.dataset.filter}.on`, on) }); draw(); return true;
        case "flt-set": if (Number.isFinite(n)) { await saveFilters({ filters: withPart(el.dataset.path!, n) }); draw(); } return true;
      }
      const name = edit.slice(3) as keyof CloudAlphaChange; await readHeadset({ [name]: name === "offAfterMin" ? n : on }); return true;
    },
  };
}
export type SoundScreen = ReturnType<typeof createSoundScreen>;
