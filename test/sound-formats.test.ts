import { describe, expect, test } from "vitest";
import { formatName, guid, guidText, readFormat, usbOf, writeFormat } from "../electron/sound/formats.ts";

// The bytes Windows keeps for a Blue Yeti's "2 channel, 16 bit, 48000 Hz": WAVEFORMATEXTENSIBLE.
const YETI = Buffer.from("feff" + "0200" + "80bb0000" + "00ee0200" + "0400" + "1000" + "1600" + "1000" + "03000000" + "0100000000001000800000aa00389b71", "hex");

describe("sound formats, as Windows stores them", () => {
  test("reads the long form", () => { expect(readFormat(YETI)).toEqual({ rate: 48000, bits: 16, channels: 2, float: false }); });
  test("writes the same bytes back", () => { expect(writeFormat({ rate: 48000, bits: 16, channels: 2, float: false }).toString("hex")).toBe(YETI.toString("hex")); });
  test("reads the short form, and one with 24 bits in 32", () => {
    expect(readFormat(Buffer.from("0100010044ac0000885801000200100000 00".replace(/ /g, ""), "hex"))).toEqual({ rate: 44100, bits: 16, channels: 1, float: false });
    const packed = writeFormat({ rate: 96000, bits: 24, channels: 2, float: false }, 32); expect(packed.readUInt16LE(14)).toBe(32); expect(readFormat(packed)).toEqual({ rate: 96000, bits: 24, channels: 2, float: false });
  });
  test("refuses what is too short to be one", () => { expect(readFormat(Buffer.alloc(10))).toBeNull(); });
  test("has a name people know from Windows", () => { expect(formatName({ rate: 48000, bits: 24, channels: 1, float: false })).toBe("24-bit, 48 kHz"); expect(formatName({ rate: 44100, bits: 16, channels: 2, float: false })).toBe("16-bit, 44.1 kHz"); });
});

test("GUIDs go in and out the way COM lays them out", () => {
  expect(guid("{A95664D2-9614-4F35-A746-DE8DB63617E6}").toString("hex")).toBe("d26456a91496354fa746de8db63617e6");
  expect(guidText(guid("{A95664D2-9614-4F35-A746-DE8DB63617E6}"))).toBe("{a95664d2-9614-4f35-a746-de8db63617e6}");
});

test("finds the USB device behind a sound device", () => {
  expect(usbOf("{1}.USB\\VID_B58E&PID_9E84&MI_00\\6&1A2B3C4D&0&0000")).toEqual({ vendorId: 0xb58e, productId: 0x9e84 });
  expect(usbOf("{1}.USB\\VID_03F0&PID_098D&MI_03\\7&22&0&0003")).toEqual({ vendorId: 0x03f0, productId: 0x098d });
  expect(usbOf("{1}.HDAUDIO\\FUNC_01&VEN_10EC&DEV_0897\\5&1")).toBeNull(); expect(usbOf(null)).toBeNull();
});
