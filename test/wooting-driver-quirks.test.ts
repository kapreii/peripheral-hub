// Evidence for why some writes in driver 1.24.1 go to the wrong profile. Byte 3 of an ARM output
// frame is the flags byte: save | profileIndex << 1 (Wootility class St / OpenMouse wootingProfileFlags).
import { describe, expect, test } from "vitest";
import {
  encodeWootingActuationProfileReport, encodeWootingRgbProfileCoreReport, encodeWootingRapidTriggerProfileReport,
} from "@openmouse/keyboard-protocol/wooting";

const msg = new Uint8Array([0x0a, 0x00]);
const profileOf = (flags: number) => (flags >> 1) & 0x1f;

describe("driver 1.24.1 output flags", () => {
  test("RGB core puts the raw slot in the flags byte, so slot 1 means 'save, profile 0'", () => {
    const flags = encodeWootingRgbProfileCoreReport(1, msg).data[3];
    expect(flags & 1).toBe(1);
    expect(profileOf(flags)).toBe(0);
  });
  test("per-key actuation as the driver sends it never carries a profile index (always profile 0)", () => {
    expect(profileOf(encodeWootingActuationProfileReport(msg, { save: true }).data[3])).toBe(0);
  });
  test("given a profile index, the encoder does tag it (what the hub now passes)", () => {
    expect(profileOf(encodeWootingActuationProfileReport(msg, { save: true, profileIndex: 2 }).data[3])).toBe(2);
    expect(profileOf(encodeWootingRapidTriggerProfileReport(msg, { save: true, profileIndex: 3 }).data[3])).toBe(3);
  });
});
