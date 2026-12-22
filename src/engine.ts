// The helper page: no window, no picture. It exists only while the voice filters are switched on, so that they go on
// working while the hub sits in the tray.
import { Rig, type End } from "./sound/rig.ts";
import type { Filters, Meters } from "./sound/chain.ts";

export interface EngineConfig { filters: Filters; mic: End; out: End }
export type EngineState = { state: "starting" } | { state: "running" } | { state: "waiting"; why: string };
declare global { interface Window { engine?: { onConfig(run: (c: EngineConfig) => void): void; ready(): void; say(s: EngineState): void; meters(m: Meters): void; unblock?(): Promise<boolean> } } }

const hub = window.engine!; let rig: Rig | null = null, config: EngineConfig | null = null, turn = 0, retry: ReturnType<typeof setTimeout> | undefined;
const place = (c: EngineConfig) => JSON.stringify([c.mic, c.out]);
async function start() {
  const mine = ++turn, c = config; clearTimeout(retry); await rig?.stop(); rig = null; if (!c) return;
  hub.say({ state: "starting" });
  try {
    const next = await Rig.start({ ...c, onMeters: (m) => hub.meters(m), onEnd: (why) => { hub.say({ state: "waiting", why }); again(); } });
    if (mine !== turn) return void next.stop();
    rig = next; if (config) rig.set(config.filters); hub.say({ state: "running" });
  } catch (e) { if (mine === turn) { hub.say({ state: "waiting", why: (e as Error).message }); again(); } }
}
/** A microphone that was unplugged comes back sooner or later. */
function again() { clearTimeout(retry); retry = setTimeout(() => void start(), 5000); }
hub.onConfig((c) => { const same = config && place(config) === place(c); config = c; if (same && rig) rig.set(c.filters); else void start(); });
navigator.mediaDevices.addEventListener("devicechange", () => { if (!rig) { clearTimeout(retry); retry = setTimeout(() => void start(), 700); } });
hub.ready();
