import { describe, expect, test } from "vitest";
import {
  decodeKeyMapping, encodeKeyMapping, frameProfileOutput, keymapReadCommand, keymapWritePacket,
} from "../src/drivers/wooting/keymap.ts";

const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join(" ");
const bytes = (s: string) => Uint8Array.from(s.split(" ").map((x) => parseInt(x, 16)));

describe("KeyMapping protobuf (profiles.KeyMapping { rows: MatrixBytesRow { bytes values = 1 } = 1 })", () => {
  test("encodes rows of one-byte key codes", () => {
    expect(hex(encodeKeyMapping([[1, 2], [255]]))).toBe("0a 04 0a 02 01 02 0a 03 0a 01 ff");
  });
  test("decodes what it encodes", () => {
    expect(decodeKeyMapping(bytes("0a 04 0a 02 01 02 0a 03 0a 01 ff"))).toEqual([[1, 2], [255]]);
  });
  test("an empty body is an empty layer", () => {
    expect(decodeKeyMapping(new Uint8Array())).toEqual([]);
  });
  test("refuses bytes that are not a KeyMapping", () => {
    expect(decodeKeyMapping(bytes("12 01 05"))).toBeNull();
  });
});

describe("output framing", () => {
  // OpenMouse capture on a 60HE+: save two keys at 0.30 mm (output 0x15, flags 01).
  const CAPTURED_0x15 = "d1 da 15 01 0e 00 22 0c 08 a0 80 b4 a6 04 08 ad 81 b4 a6 04";
  test("profile-type framing reproduces a captured Wootility packet", () => {
    const body = bytes("22 0c 08 a0 80 b4 a6 04 08 ad 81 b4 a6 04");
    const { reportId, data } = frameProfileOutput(0x15, { save: true, profileIndex: 0 }, body);
    expect(reportId).toBe(1);
    expect(hex(data.subarray(0, 20))).toBe(CAPTURED_0x15);
    expect(data.length).toBe(32);
  });

  test("keymap write adds the layer byte and a 16-bit 'additional' before the length", () => {
    const { reportId, data } = keymapWritePacket({ layer: 1, save: true, profileIndex: 0, rows: [[1, 2], [255]] });
    expect(reportId).toBe(1);
    expect(hex(data.subarray(0, 20))).toBe("d1 da 14 01 01 00 00 0b 00 0a 04 0a 02 01 02 0a 03 0a 01 ff");
  });

  test("a full 6x21 layer moves to the 254-byte report", () => {
    const rows = Array.from({ length: 6 }, () => Array(21).fill(255));
    expect(keymapWritePacket({ layer: 0, save: true, profileIndex: 0, rows }).reportId).toBe(3);
  });

  test("profile 2 on the onboard namespace sets the index bits", () => {
    expect(keymapWritePacket({ layer: 0, save: false, profileIndex: 2, rows: [] }).data[3]).toBe(0b0000_0100);
  });
});

describe("read command (feature 0x30, parameter selector | layer << 16)", () => {
  test("active profile, Fn layer 1", () => {
    expect(hex(keymapReadCommand(1))).toBe("d1 da 30 ff ff 01 00");
  });
  test("profile 0, main layer", () => {
    expect(hex(keymapReadCommand(0, 0))).toBe("d1 da 30 00 00 00 00");
  });
});
