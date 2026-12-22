import { describe, expect, test } from "vitest";
import { gearFrom } from "../src/gear/catalog.ts";
import type { SoundDevice } from "../electron/sound/windows-sound.ts";

const PC = "{00000000-0000-0000-ffff-ffffffffffff}";
const end = (over: Partial<SoundDevice>): SoundDevice => ({ id: `${over.flow}-${over.device}`, flow: "in", device: "", part: "", kind: "microphone", container: null, usb: null, volume: 1, db: 0, minDb: -96, maxDb: 0, muted: false, channels: [1, 1],
  format: { rate: 48000, bits: 16, channels: 2, float: false }, isDefault: false, isDefaultForCalls: false, enhancements: null, ...over });
const yeti = [end({ flow: "in", device: "Yeti Stereo Microphone", part: "Microphone", container: "{aa}", usb: { vendorId: 0xb58e, productId: 0x9e84 } }), end({ flow: "out", device: "Yeti Stereo Microphone", part: "Speakers", kind: "speakers", container: "{aa}", usb: { vendorId: 0xb58e, productId: 0x9e84 } })];
const cloud = [end({ flow: "out", device: "HyperX Cloud Alpha Wireless", part: "Headphones", kind: "headphones", container: "{bb}", usb: { vendorId: 0x03f0, productId: 0x098d } }), end({ flow: "in", device: "HyperX Cloud Alpha Wireless", part: "Microphone", container: "{bb}", usb: { vendorId: 0x03f0, productId: 0x098d } })];
const board = [end({ flow: "out", device: "Realtek(R) Audio", part: "Speakers", kind: "speakers", container: PC }), end({ flow: "in", device: "Realtek(R) Audio", part: "Line In", kind: "line", container: PC })];
const monitor = end({ flow: "out", device: "NVIDIA High Definition Audio", part: "MAG 272Q X24", kind: "digital", container: "{cc}" });
const cable = [end({ flow: "out", device: "VB-Audio Virtual Cable", part: "CABLE Input", kind: "speakers", container: PC }), end({ flow: "in", device: "VB-Audio Virtual Cable", part: "CABLE Output", kind: "line", container: PC })];
const brief = (d: SoundDevice[]) => gearFrom(d).map((g) => [g.kind, `${g.brand} ${g.name}`.trim(), g.mics.length, g.outs.length]);

describe("what is plugged in, from Windows' list of sound devices", () => {
  test("a Blue Yeti is one microphone, headphone jack included", () => { expect(brief(yeti)).toEqual([["mic", "Blue Yeti", 1, 1]]); });
  test("a wireless headset is one headset", () => { expect(brief(cloud)).toEqual([["headset", "HyperX Cloud Alpha Wireless", 1, 1]]); });
  test("the PC's own sockets and the monitors go together, last", () => { expect(brief([...board, monitor, ...yeti, ...cloud])).toEqual([["mic", "Blue Yeti", 1, 1], ["headset", "HyperX Cloud Alpha Wireless", 1, 1], ["pc", "This PC's sound", 1, 2]]); });
  test("virtual cables are no hardware, but can be found for the filters", () => { expect(brief([...cable, ...yeti])).toEqual([["mic", "Blue Yeti", 1, 1], ["virtual", "VB-Audio Virtual Cable", 1, 1]]); });
  test.each([
    ["mic", "Elgato Wave:3", { device: "Elgato Wave:3", usb: { vendorId: 0x0fd9, productId: 0x0070 } }],
    ["mic", "RØDE NT-USB Mini", { device: "RØDE NT-USB Mini", usb: { vendorId: 0x19f7, productId: 0x0015 } }],
    ["mic", "Fifine K669", { device: "Fifine K669", usb: { vendorId: 0x0c76, productId: 1 } }],
  ] as const)("other makers: %s %s", (kind, name, over) => { expect(brief([end({ ...over, container: "{x}" })])).toEqual([[kind, name, 1, 0]]); });
  test("audio interfaces are told from headsets", () => {
    const at = (device: string, vendorId: number) => (["in", "out"] as const).map((flow) => end({ flow, device, kind: flow === "in" ? "line" : "speakers", container: `{${vendorId}}`, usb: { vendorId, productId: 1 } }));
    expect(brief(at("Scarlett 2i2 USB", 0x1235))).toEqual([["interface", "Focusrite Scarlett 2i2 USB", 1, 1]]);
    expect(brief(at("GoXLR", 0x1220))).toEqual([["interface", "TC-Helicon GoXLR", 1, 1]]);
    expect(brief(at("Universal Audio Volt 2", 0x2b5a))[0][0]).toBe("interface");
    expect(brief(at("Arctis Nova 7", 0x1038))[0][0]).toBe("headset");
  });
  test("two of the same stay two, and Windows' own numbering doesn't show", () => {
    const second = yeti.map((d) => ({ ...d, id: `${d.id}2`, device: `2- ${d.device}`, container: "{dd}" })); expect(brief([...yeti, ...second])).toEqual([["mic", "Blue Yeti", 1, 1], ["mic", "Blue Yeti", 1, 1]]);
    const ids = gearFrom([...yeti, ...second]).map((g) => g.id); expect(new Set(ids).size).toBe(2);
  });
  test("the id stays the same when it is plugged in again", () => { expect(gearFrom(yeti)[0].id).toBe(gearFrom([...yeti].reverse())[0].id); });
  test("nothing there, nothing listed", () => { expect(gearFrom([])).toEqual([]); });
});
