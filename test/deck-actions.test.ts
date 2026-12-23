import { createHash } from "node:crypto";
import { describe, expect, test } from "vitest";
import { createActions } from "../electron/deck/actions.ts";
import { hotkeyEvents, mediaEvents, packInputs, textEvents } from "../electron/deck/keys.ts";
import { createObs, type SocketLike } from "../electron/deck/obs.ts";
import type { DeckAction } from "../src/gear/deck.ts";

describe("keys pressed for a deck", () => {
  test("a hotkey: down in order, up in reverse", () => { expect(hotkeyEvents([0x11, 0x10, 0x4d])).toEqual([{ vk: 0x11, up: false }, { vk: 0x10, up: false }, { vk: 0x4d, up: false }, { vk: 0x4d, up: true }, { vk: 0x10, up: true }, { vk: 0x11, up: true }]); });
  test("media keys are single keys", () => { expect(mediaEvents("play")).toEqual([{ vk: 0xb3, up: false }, { vk: 0xb3, up: true }]); expect(mediaEvents("louder")[0]).toMatchObject({ vk: 0xaf }); });
  test("a text goes letter by letter, whatever the keyboard's language, line breaks as Enter", () => { expect(textEvents("é😀\n")).toEqual([{ char: 0xe9, up: false }, { char: 0xe9, up: true }, { char: 0xd83d, up: false }, { char: 0xd83d, up: true }, { char: 0xde00, up: false }, { char: 0xde00, up: true }, { vk: 0x0d, up: false }, { vk: 0x0d, up: true }]); });
  test("Windows' INPUT record: 40 bytes each, arrows marked as extended keys", () => {
    const b = packInputs([{ vk: 0x25, up: false }, { vk: 0x4d, up: true }, { char: 0xe9, up: false }], () => 0x1e); expect(b).toHaveLength(120); expect(b.readUInt32LE(0)).toBe(1); expect([b.readUInt16LE(8), b.readUInt16LE(10), b.readUInt32LE(12)]).toEqual([0x25, 0x1e, 1]); expect([b.readUInt16LE(48), b.readUInt32LE(52)]).toEqual([0x4d, 2]); expect([b.readUInt16LE(88), b.readUInt16LE(90), b.readUInt32LE(92)]).toEqual([0, 0xe9, 4]);
  });
});

/** The far end of OBS' WebSocket, version 5. */
class FakeObs implements SocketLike {
  static last: FakeObs; onopen: (() => void) | null = null; onmessage: ((e: { data: unknown }) => void) | null = null; onclose: (() => void) | null = null; onerror: (() => void) | null = null; got: Record<string, unknown>[] = []; closed = false;
  constructor(readonly password: string | null = null) { FakeObs.last = this; queueMicrotask(() => this.say(0, { rpcVersion: 1, ...(password ? { authentication: { challenge: "ch", salt: "sa" } } : {}) })); }
  say(op: number, d: object) { this.onmessage?.({ data: JSON.stringify({ op, d }) }); }
  send(text: string) {
    const { op, d } = JSON.parse(text); this.got.push({ op, ...d }); const sha = (t: string) => createHash("sha256").update(t).digest("base64");
    if (op === 1) queueMicrotask(() => { if (this.password && d.authentication !== sha(sha(this.password + "sa") + "ch")) { this.closed = true; return this.onclose?.(); } this.say(2, { negotiatedRpcVersion: 1 }); });
    if (op === 6) queueMicrotask(() => this.say(7, { requestId: d.requestId, requestType: d.requestType, requestStatus: { result: d.requestType !== "SetCurrentProgramScene" || d.requestData.sceneName !== "Gone", code: 600, comment: "No source was found" }, responseData: d.requestType === "GetSceneList" ? { scenes: [{ sceneName: "BRB" }, { sceneName: "Game" }] } : d.requestType === "GetInputList" ? { inputs: [{ inputName: "Mic/Aux" }] } : d.requestType === "GetRecordStatus" || d.requestType === "GetStreamStatus" ? { outputActive: d.requestType === "GetRecordStatus" } : {} }));
  }
  close() { this.closed = true; this.onclose?.(); }
}
const settle = () => new Promise((r) => setTimeout(r, 5));
describe("OBS", () => {
  test("connects with a password, and knows what is running", async () => { const o = createObs({ socket: () => new FakeObs("geheim"), config: () => ({ port: 4455, password: "geheim" }), changed: () => {}, timeout: 200 }); await o.connect(); expect(o.state).toEqual({ connected: true, error: null, record: true, stream: false }); expect(await o.lists()).toEqual({ scenes: ["Game", "BRB"], inputs: ["Mic/Aux"] }); });
  test("a wrong password and an OBS that isn't running are told apart", async () => {
    const wrong = createObs({ socket: () => new FakeObs("a"), config: () => ({ port: 4455, password: "b" }), changed: () => {}, timeout: 200 }); await wrong.connect(); expect(wrong.state.error).toMatch(/password/i);
    const off = createObs({ socket: () => { const s = { send() {}, close() {}, onopen: null, onmessage: null, onclose: null, onerror: null } as unknown as SocketLike; queueMicrotask(() => { s.onerror?.(); s.onclose?.(); }); return s; }, config: () => ({ port: 4455, password: "" }), changed: () => {}, timeout: 200 }); await off.connect(); expect(off.state).toMatchObject({ connected: false }); expect(off.state.error).toMatch(/WebSocket/);
  });
  test("its requests, and what OBS says when one fails", async () => {
    const o = createObs({ socket: () => new FakeObs(), config: () => ({ port: 4455, password: "" }), changed: () => {}, timeout: 200 }); expect(await o.run("scene", "Game")).toBeNull(); const asked = () => FakeObs.last.got.filter((g) => g.op === 6).map((g) => g.requestType).slice(-1)[0]; expect(asked()).toBe("SetCurrentProgramScene"); await o.run("record", ""); expect(asked()).toBe("ToggleRecord"); await o.run("stream", ""); expect(asked()).toBe("ToggleStream"); await o.run("replay", ""); expect(asked()).toBe("SaveReplayBuffer"); await o.run("mute", "Mic/Aux"); expect(FakeObs.last.got.at(-1)).toMatchObject({ requestType: "ToggleInputMute", requestData: { inputName: "Mic/Aux" } }); expect(await o.run("scene", "Gone")).toMatch(/No source was found/);
  });
  test("follows what is started in OBS itself, and notices when it closes", async () => { let n = 0; const o = createObs({ socket: () => new FakeObs(), config: () => ({ port: 4455, password: "" }), changed: () => { n++; }, timeout: 200 }); await o.connect(); FakeObs.last.say(5, { eventType: "StreamStateChanged", eventData: { outputActive: true } }); expect(o.state.stream).toBe(true); expect(n).toBeGreaterThan(0); FakeObs.last.close(); await settle(); expect(o.state).toMatchObject({ connected: false, stream: false, record: false }); });
});

describe("carrying an action out", () => {
  function setup() { const did: string[] = [], mics = [{ id: "m", flow: "in", isDefault: true, muted: false }, { id: "o", flow: "out", isDefault: true, muted: false }];
    const act = createActions({ openPath: async (p) => (did.push(`path ${p}`), /gone/.test(p) ? "Failed to open path" : ""), openAddress: async (u) => void did.push(`url ${u}`), send: (e) => (did.push(`keys ${e.length}`), !e.some((x) => (x as { vk?: number }).vk === 0x7b)), sound: { list: async () => mics as never, change: async (id, c) => { did.push(`${id} ${JSON.stringify(c)}`); return { devices: [], error: null }; } }, toggleFilters: () => { did.push("filters"); return null; }, play: async (f, v) => (did.push(`play ${f} ${v}`), null), obs: { run: async (w, n) => (did.push(`obs ${w} ${n}`), null) }, wait: async () => {} }); return { act, did }; }
  test("each kind goes to its place", async () => {
    const { act, did } = setup(); const all: DeckAction[] = [{ do: "open", target: "C:\\a.exe" }, { do: "open", target: "https://x.y" }, { do: "keys", keys: "Ctrl+M" }, { do: "media", key: "next" }, { do: "text", text: "ab" }, { do: "mic" }, { do: "filters" }, { do: "sound", file: "C:\\h.mp3", volume: 50 }, { do: "obs", what: "record", name: "" }];
    for (const a of all) expect(await act(a)).toBeNull(); expect(did).toEqual(["path C:\\a.exe", "url https://x.y", "keys 2", "keys 2", "keys 2", "keys 4", 'm {"muted":true}', "filters", "play C:\\h.mp3 50", "obs record "]);
  });
  test("what goes wrong is said in words", async () => { const { act } = setup(); expect(await act({ do: "open", target: "C:\\gone.exe" })).toMatch(/gone\.exe/); expect(await act({ do: "keys", keys: "F12" })).toMatch(/administrator/); });
});

test("OBS: a new password counts at once, also while the hub is still trying the old one", async () => {
  let password = "old", made = 0; const sockets: { closed: boolean }[] = [];
  const o = createObs({ config: () => ({ port: 4455, password }), changed: () => {}, timeout: 400, socket: () => {
    if (++made > 1) return new FakeObs("new"); const deaf = { closed: false, send() {}, close() { deaf.closed = true; }, onopen: null, onmessage: null, onclose: null, onerror: null } as SocketLike & { closed: boolean }; sockets.push(deaf); return deaf; } });
  const first = o.connect(); password = "new"; o.close(); await o.connect(); expect(o.state).toMatchObject({ connected: true, error: null }); await first; expect(o.state.connected).toBe(true); expect(sockets[0].closed).toBe(true);
});
