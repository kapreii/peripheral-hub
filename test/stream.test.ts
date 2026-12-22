import { describe, expect, test } from "vitest";
import { LiveStream } from "../src/live/stream.ts";

function board() {
  const listeners = new Set<(e: unknown) => void>(), log: string[] = [];
  const device = {
    opened: false,
    async open() { await Promise.resolve(); this.opened = true; log.push("open"); },
    async close() { await Promise.resolve(); this.opened = false; log.push("close"); },
    addEventListener: (_: string, f: (e: unknown) => void) => listeners.add(f),
    removeEventListener: (_: string, f: (e: unknown) => void) => listeners.delete(f),
  };
  return { source: { device: device as unknown as HIDDevice, version: 2 as const }, device, listeners, log };
}
const press = (b: ReturnType<typeof board>) => b.listeners.forEach((f) => f({ reportId: 0, data: new DataView(Uint8Array.from([0x61, 4, 1, 200, ...new Array(28).fill(0)]).buffer) }));

describe("the key stream runs only while a screen shows it", () => {
  test("opens, delivers, and really closes the connection afterwards", async () => {
    const b = board(), got: number[] = []; let lost = 0;
    const s = new LiveStream((k) => got.push(k.length), () => lost++);
    await s.show(b.source); press(b);
    expect(got).toEqual([1]); expect(b.device.opened).toBe(true);
    await s.show(null); press(b);
    expect(got).toEqual([1]); expect(b.device.opened).toBe(false); expect(lost).toBe(1);
  });
  test("asking again for the same one changes nothing", async () => {
    const b = board(), s = new LiveStream(() => {}, () => {});
    await s.show(b.source); await s.show(b.source);
    expect(b.log).toEqual(["open"]); expect(b.listeners.size).toBe(1);
  });
  test("quick back and forth between screens ends in the last state, with nothing left open", async () => {
    const b = board(), s = new LiveStream(() => {}, () => {});
    void s.show(b.source); void s.show(null); void s.show(b.source); await s.show(null);
    expect(b.device.opened).toBe(false); expect(b.listeners.size).toBe(0);
  });
  test("never closes the connection that the settings use", async () => {
    const b = board(), s = new LiveStream(() => {}, () => {});
    await b.device.open();
    await s.show(b.source, b.source.device); await s.show(null);
    expect(b.device.opened).toBe(true); expect(b.listeners.size).toBe(0);
  });
  test("an unplugged keyboard is replaced by the new connection", async () => {
    const a = board(), b = board(), s = new LiveStream(() => {}, () => {});
    await s.show(a.source); a.device.opened = false; await s.show(b.source);
    expect(b.device.opened).toBe(true); expect(a.listeners.size).toBe(0);
  });
});
