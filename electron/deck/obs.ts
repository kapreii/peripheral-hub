// OBS Studio, over its own WebSocket (version 5, part of OBS since 28). Only to this computer.
import { createHash } from "node:crypto";
import type { ObsWhat } from "../../src/gear/deck.ts";

export interface SocketLike { send(text: string): void; close(): void; onopen: unknown; onmessage: ((e: { data: unknown }) => void) | null; onclose: (() => void) | null; onerror: (() => void) | null }
export interface ObsConfig { port: number; password: string }
export interface ObsState { connected: boolean; error: string | null; record: boolean; stream: boolean }
interface Parts { socket(url: string): SocketLike; config(): ObsConfig; changed(): void; timeout?: number }
type Data = Record<string, any>;

const sha = (t: string) => createHash("sha256").update(t).digest("base64");
const OUTPUTS = 64; // the events about recording and streaming
const REQUEST: Record<ObsWhat, (name: string) => [string, Data?]> = { scene: (sceneName) => ["SetCurrentProgramScene", { sceneName }], record: () => ["ToggleRecord"], stream: () => ["ToggleStream"], replay: () => ["SaveReplayBuffer"], mute: (inputName) => ["ToggleInputMute", { inputName }] };
const NOT_THERE = "OBS doesn't answer. Start OBS, and switch on its WebSocket server under Tools > WebSocket Server Settings.";

export function createObs({ socket, config, changed, timeout = 4000 }: Parts) {
  const state: ObsState = { connected: false, error: null, record: false, stream: false }; let ws: SocketLike | null = null, asked = 0, going: Promise<void> | null = null, giveUp: (() => void) | null = null;
  const waiting = new Map<string, (d: Data) => void>();
  const set = (c: Partial<ObsState>) => { const before = JSON.stringify(state); Object.assign(state, c); if (JSON.stringify(state) !== before) changed(); };
  const ask = (requestType: string, requestData?: Data) => new Promise<Data>((done, fail) => {
    if (!ws) return fail(new Error(NOT_THERE)); const requestId = String(++asked), t = setTimeout(() => { waiting.delete(requestId); fail(new Error("OBS did not answer.")); }, timeout);
    waiting.set(requestId, (d) => { clearTimeout(t); if (d.requestStatus?.result) done(d.responseData ?? {}); else fail(new Error(`OBS says: ${d.requestStatus?.comment || "that didn't work"}.`)); });
    ws.send(JSON.stringify({ op: 6, d: { requestType, requestId, ...(requestData ? { requestData } : {}) } }));
  });
  function connect(): Promise<void> {
    if (state.connected) return Promise.resolve();
    if (going) return going;
    const mine: Promise<void> = new Promise<void>((done) => {
      const { port, password } = config(), s = socket(`ws://127.0.0.1:${port}`); let needs = false, open = false, over = false;
      const end = (error: string | null) => { if (over) return; over = true; clearTimeout(t); if (going === mine) { going = null; giveUp = null; } if (error) { ws = null; set({ connected: false, error, record: false, stream: false }); } done(); };
      const t = setTimeout(() => { end(NOT_THERE); s.close(); }, timeout);
      giveUp = () => { over = true; clearTimeout(t); done(); s.close(); }; // the settings changed: this attempt counts for nothing
      s.onerror = () => {}; // a close always follows
      s.onclose = () => { if (!over) return end(needs ? "OBS did not accept the password. It is under Tools > WebSocket Server Settings > Show Connect Info." : NOT_THERE); if (open && ws === s) { ws = null; waiting.clear(); set({ connected: false, record: false, stream: false }); } };
      s.onmessage = ({ data }) => {
        if (over && !open) return; let m: { op: number; d: Data }; try { m = JSON.parse(String(data)); } catch { return; }
        if (m.op === 0) { const a = m.d.authentication; needs = !!a; s.send(JSON.stringify({ op: 1, d: { rpcVersion: 1, eventSubscriptions: OUTPUTS, ...(a ? { authentication: sha(sha(password + a.salt) + a.challenge) } : {}) } })); }
        else if (m.op === 2) { ws = s; open = true; void (async () => { const on = async (r: string) => !!(await ask(r).catch(() => ({} as Data))).outputActive, record = await on("GetRecordStatus"), stream = await on("GetStreamStatus"); set({ connected: true, error: null, record, stream }); end(null); })(); }
        else if (m.op === 5) { if (m.d.eventType === "RecordStateChanged") set({ record: !!m.d.eventData?.outputActive }); if (m.d.eventType === "StreamStateChanged") set({ stream: !!m.d.eventData?.outputActive }); }
        else if (m.op === 7) { const w = waiting.get(m.d.requestId); waiting.delete(m.d.requestId); w?.(m.d); }
      };
    });
    return going = mine;
  }
  return {
    state, connect,
    close() { giveUp?.(); giveUp = null; going = null; const s = ws; ws = null; waiting.clear(); s?.close(); set({ connected: false, error: null, record: false, stream: false }); },
    async run(what: ObsWhat, name: string): Promise<string | null> { await connect(); if (!state.connected) return state.error; try { await ask(...REQUEST[what](name)); return null; } catch (e) { return (e as Error).message; } },
    /** What can be chosen, scenes in the order OBS shows them. */
    async lists(): Promise<{ scenes: string[]; inputs: string[] }> {
      await connect(); if (!state.connected) return { scenes: [], inputs: [] }; const names = (v: unknown, k: string) => (Array.isArray(v) ? v.map((x: Data) => String(x[k] ?? "")).filter(Boolean) : []);
      return { scenes: names((await ask("GetSceneList").catch(() => ({} as Data))).scenes, "sceneName").reverse(), inputs: names((await ask("GetInputList").catch(() => ({} as Data))).inputs, "inputName") };
    },
  };
}
export type Obs = ReturnType<typeof createObs>;
