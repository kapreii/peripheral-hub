// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { analogSource, decodeAnalogV1, decodeAnalogV2, matrixForCode, matrixForUsage } from "../src/live/analog.ts";
import { LiveKeys } from "../src/live/live-keys.ts";
import { ReportRate } from "../src/live/pointer.ts";

const frame = (...entries: number[][]) => Uint8Array.from([...entries.flat(), ...Array(64 - entries.flat().length).fill(0)]);
/** One 4-byte entry of Wooting's analog protocol v2 (wooting-analog-sdk device.rs): position, key, flags, value. */
const v2 = (matrix: number, value1023: number, actuated: boolean, key = 4) => [matrix, key, (actuated ? 1 : 0) | ((value1023 & 3) << 6), value1023 >> 2];

describe("Wooting live key stream", () => {
  test("v2: position, 10-bit depth and the board's own actuated flag", () => {
    expect(decodeAnalogV2(frame(v2(0x61, 1023, true), v2(0x20, 512, false)))).toEqual([
      { matrix: 0x61, mm: 4, actuated: true }, { matrix: 0x20, mm: (512 / 1023) * 4, actuated: false },
    ]);
  });
  test("v2: an all-zero frame means every key is up", () => expect(decodeAnalogV2(frame())).toEqual([]));
  test("v1: 3-byte entries name a USB key, mapped to its place on the board", () => {
    expect(decodeAnalogV1(Uint8Array.from([0, 0x04, 255, 0, 0x29, 51, 0, 0, 0]))).toEqual([
      { matrix: 0x61, mm: 4, actuated: null }, { matrix: 0x20, mm: 0.8, actuated: null },
    ]);
  });
  test("picks the newer interface when the board has both", () => {
    const dev = (page: number) => ({ vendorId: 0x31e3, productId: 0x1310, collections: [{ usagePage: page, usage: 1 }] }) as unknown as HIDDevice;
    const [cfg, v1, v2d] = [0xff55, 0xff54, 0xff53].map(dev);
    expect(analogSource([cfg, v1, v2d], cfg)).toEqual({ device: v2d, version: 2 });
    expect(analogSource([cfg, v1], cfg)).toEqual({ device: v1, version: 1 });
    expect(analogSource([cfg], cfg)).toBeNull();
  });
  test("ordinary key events find the same keys", () => {
    expect([matrixForCode("KeyA"), matrixForCode("Escape"), matrixForCode("ShiftLeft"), matrixForCode("Space"), matrixForCode("F13")]).toEqual([0x61, 0x20, expect.any(Number), expect.any(Number), null]);
    expect(matrixForUsage(0x04)).toBe(0x61);
  });
});

describe("LiveKeys", () => {
  test("follows a key down and back up, and remembers the last one", () => {
    const live = new LiveKeys(() => 2);
    live.frame([{ matrix: 5, mm: 0.5, actuated: null }]);
    expect(live.get(5)).toMatchObject({ mm: 0.5, actuated: false });
    live.frame([{ matrix: 5, mm: 2.4, actuated: null }]);
    expect(live.get(5)).toMatchObject({ mm: 2.4, actuated: true });
    live.frame([]);
    expect(live.get(5)).toBeUndefined();
    expect(live.last).toBe(5);
  });
  test("trusts the board's actuated flag over the hub's guess", () => {
    const live = new LiveKeys(() => 2);
    live.frame([{ matrix: 5, mm: 1, actuated: true }]);
    expect(live.get(5)!.actuated).toBe(true);
  });
  test("plain key events only count until the analog stream speaks", () => {
    const live = new LiveKeys(() => 2);
    live.digital(7, true); expect(live.get(7)).toMatchObject({ mm: 4, actuated: true });
    live.digital(7, false); expect(live.get(7)).toBeUndefined();
    live.frame([]);
    live.digital(7, true); expect(live.get(7)).toBeUndefined();
  });
  test("releases everything when the window loses focus", () => {
    const live = new LiveKeys(() => 2);
    live.frame([{ matrix: 5, mm: 1, actuated: null }]); live.reset();
    expect([...live.keys()]).toEqual([]);
  });
});

describe("mouse report rate", () => {
  test("measures reports per second over the last moments of movement", () => {
    const r = new ReportRate();
    for (let i = 0; i <= 500; i++) r.add(i);
    expect(r.hz(500)).toBeCloseTo(1000, -2);
  });
  test("is nothing when the mouse rests", () => { const r = new ReportRate(); r.add(0); r.add(1); expect(r.hz(2000)).toBeNull(); });
});
