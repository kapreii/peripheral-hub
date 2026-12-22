// The helper page: no window, no picture. It exists only while the voice filters are switched on, so that they go on
// working while the hub sits in the tray.
import { browserId, Rig, type End } from "./sound/rig.ts";
import type { Filters, Meters } from "./sound/chain.ts";

export interface EngineConfig { filters: Filters; mic: End; out: End }
export type EngineState = { state: "starting" } | { state: "running" } | { state: "waiting"; why: string };
/** One sound of a deck's key: heard here, and by the others when a cable for the voice is chosen. */
export interface PlayOrder { id: number; file: string; bytes: Uint8Array<ArrayBuffer>; volume: number; also: End | null }
export interface PlayAnswer { id: number; error: string | null; ended: boolean }
declare global { interface Window { engine?: { onConfig(run: (c: EngineConfig | null) => void): void; onPlay(run: (p: PlayOrder) => void): void; played(a: PlayAnswer): void; ready(): void; say(s: EngineState): void; meters(m: Meters): void; unblock?(): Promise<boolean> } } }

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
hub.onConfig((c) => { const same = config && c && place(config) === place(c); config = c; if (same && rig && c) rig.set(c.filters); else void start(); });
navigator.mediaDevices.addEventListener("devicechange", () => { if (!rig) { clearTimeout(retry); retry = setTimeout(() => void start(), 700); } });
/** Sounds that are playing, by their file: pressing the key again stops it. */
const playing = new Map<string, () => void>();
hub.onPlay(async ({ id, file, bytes, volume, also }) => {
  const stop = playing.get(file); if (stop) { stop(); return hub.played({ id, error: null, ended: true }); }
  const all: AudioContext[] = []; let over = false;
  const end = (error: string | null = null) => { if (over) return; over = true; playing.delete(file); for (const c of all) void c.close(); hub.played({ id, error, ended: true }); };
  playing.set(file, () => end());
  try {
    const cable = also && await browserId("audiooutput", also).catch(() => null), sound = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(bytes.buffer);
    for (const sinkId of ["", ...(cable ? [cable] : [])]) { const c = new AudioContext(sinkId ? { sinkId } as AudioContextOptions : {}), s = c.createBufferSource(), g = c.createGain(); all.push(c); s.buffer = sound; g.gain.value = (volume / 100) ** 2; s.connect(g).connect(c.destination); if (!sinkId) s.onended = () => end(); s.start(); await c.resume(); }
    if (!over) hub.played({ id, error: null, ended: false });
  } catch { end("That sound file can't be played. MP3, WAV, OGG, FLAC and M4A work."); }
});
hub.ready();
