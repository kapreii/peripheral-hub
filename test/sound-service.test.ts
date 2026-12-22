import { describe, expect, test, vi } from "vitest";
import { createSoundService } from "../electron/sound/service.ts";
import { DEFAULTS, merge } from "../electron/app-settings.ts";
import { OFF, PRESETS } from "../src/sound/chain.ts";
const device = { id: "{0.0.1}.{a}", flow: "in" } as never;
const setup = () => { const windows = { listSound: vi.fn(() => [device]), changeSound: vi.fn(), soundFormats: vi.fn(() => []) }; return { windows, s: createSoundService(async () => windows) }; };

describe("what the page may ask of Windows' sound settings", () => {
  test("lists devices", async () => { expect(await setup().s.list()).toEqual([device]); });
  test.each([{ volume: 0.5 }, { muted: true }, { channel: 1, volume: 0.2 }, { isDefault: true }, { isDefaultForCalls: true }, { enhancements: false }, { format: { rate: 48000, bits: 24, channels: 2, float: false } }])("passes on %j and answers with how things are now", async (change) => {
    const { s, windows } = setup(); expect(await s.change("{0.0.1}.{a}", change)).toEqual({ devices: [device], error: null }); expect(windows.changeSound).toHaveBeenCalledWith("{0.0.1}.{a}", change);
  });
  test.each([[null], [{}], [{ volume: "1" }], [{ volume: NaN }], [{ muted: 1 }], [{ channel: -1, volume: 1 }], [{ channel: 99, volume: 1 }], [{ isDefault: false }], [{ volume: 1, muted: true }], [{ format: { rate: 1e9, bits: 24, channels: 2, float: false } }], [{ format: { rate: 48000, bits: 7, channels: 2, float: false } }], [{ constructor: 1 }]])("refuses %j", async (bad) => {
    const { s, windows } = setup(); expect((await s.change("{0.0.1}.{a}", bad)).error).toMatch(/can't/); expect(windows.changeSound).not.toHaveBeenCalled();
  });
  test("only touches devices Windows lists", async () => { const { s, windows } = setup(); expect((await s.change("{0.0.0}.{other}", { volume: 1 })).error).toMatch(/not plugged in/); expect(windows.changeSound).not.toHaveBeenCalled(); });
  test("a refusal from Windows is a message", async () => { const { s, windows } = setup(); windows.changeSound.mockImplementation(() => { throw new Error("Windows refused: muting it (0x80070005)."); }); expect(await s.change("{0.0.1}.{a}", { muted: true })).toEqual({ devices: [device], error: "Windows refused: muting it (0x80070005)." }); });
  test("without Windows' sound system there is simply nothing", async () => { const s = createSoundService(async () => { throw new Error("no ole32"); }); expect(await s.list()).toEqual([]); expect((await s.change("x", { muted: true })).error).not.toBeNull(); expect(await s.formats("x", 2)).toEqual([]); });
});

describe("the filters are remembered", () => {
  const mic = { part: "Microphone", device: "Yeti Stereo Microphone" }, out = { part: "CABLE Input", device: "VB-Audio Virtual Cable" };
  test("off until switched on", () => { expect(DEFAULTS.sound).toEqual({ filters: OFF, mic: null, out: null }); });
  test("filters, microphone and target survive; nonsense doesn't get in", () => {
    const s = merge(DEFAULTS, { sound: { filters: PRESETS[1].filters, mic, out } }); expect(s.sound).toEqual({ filters: PRESETS[1].filters, mic, out });
    expect(merge(s, { sound: { filters: 5, mic: { part: 1 }, out: "x" } }).sound).toEqual({ filters: OFF, mic: null, out: null }); expect(merge(s, { closeToTray: true }).sound).toEqual(s.sound);
    expect(merge(s, { sound: { ...s.sound, mic: { part: "x".repeat(999), device: "y" } } }).sound.mic).toBeNull();
  });
});
