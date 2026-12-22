import { describe, expect, test } from "vitest";
import { createUnblock } from "../electron/sound/unblock.ts";
import { openMicrophone } from "../src/sound/allowed.ts";

// Measured on Windows (2026-12-22): switched on in Windows while the hub runs, the microphone stays "denied by system"
// for the hub's sound process, however long it waits, until that process is started again.
function windows() {
  const w = { status: "denied", processes: [{ pid: 7, serviceName: "audio.mojom.AudioService" }, { pid: 8, serviceName: "" }, { pid: 9, serviceName: "network.mojom.NetworkService" }], ended: [] as number[] };
  return { w, unblock: createUnblock({ status: () => w.status, processes: () => w.processes, end: (pid) => { w.ended.push(pid); w.processes = w.processes.filter((p) => p.pid !== pid); }, wait: async () => {} }) };
}
describe("the microphone, switched on in Windows while the hub runs", () => {
  test("only the sound process is started again, and only once Windows allows it", async () => { const { w, unblock } = windows(); expect(await unblock()).toBe(false); expect(w.ended).toEqual([]); w.status = "granted"; expect(await unblock()).toBe(true); expect(w.ended).toEqual([7]); });
  test("not over and over: when that didn't help, the reason is another one", async () => {
    const { w, unblock } = windows(); w.status = "granted"; const again = () => { w.processes.push({ pid: 10 + w.ended.length, serviceName: "audio.mojom.AudioService" }); return unblock(); };
    expect(await unblock()).toBe(true); expect(await again()).toBe(false); w.status = "denied"; expect(await unblock()).toBe(false); w.status = "granted"; expect(await again()).toBe(true); expect(new Set(w.ended).size).toBe(2);
  });
  const no = () => Promise.reject(Object.assign(new Error("Permission denied by system"), { name: "NotAllowedError" }));
  test("then the microphone is asked for once more", async () => { let asked = 0; const stream = {} as MediaStream; expect(await openMicrophone(() => (asked++ ? Promise.resolve(stream) : no()), async () => true)).toBe(stream); expect(asked).toBe(2); });
  test("still no: it says where the switch is", async () => { await expect(openMicrophone(no, async () => true)).rejects.toThrow(/Privacy & security > Microphone/); await expect(openMicrophone(no, async () => false)).rejects.toThrow(/Privacy/); await expect(openMicrophone(no)).rejects.toThrow(/Privacy/); });
  test("held by another program: that is said, and nothing is restarted", async () => { let restarts = 0; await expect(openMicrophone(() => Promise.reject(Object.assign(new Error("x"), { name: "NotReadableError" })), async () => { restarts++; return true; })).rejects.toThrow(/Another program/); expect(restarts).toBe(0); });
});
