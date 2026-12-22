import { describe, expect, test } from "vitest";
import { controllersFrom, driftOf, padKind, roundness } from "../src/gear/controllers.ts";
import { crc32, dualSenseLight, dualSenseTrigger, readDualSense } from "../src/drivers/sony/dualsense.ts";

const hid = (over: object) => ({ vendorId: 0x045e, productId: 0x0b13, usagePage: 1, usage: 5, product: "Xbox Wireless Controller", manufacturer: "", interface: 0, ...over });
describe("controllers", () => {
  test("found by what they are, once each, any brand", () => {
    expect(controllersFrom([hid({}), hid({ usage: 5, interface: 1 }), hid({ vendorId: 0x054c, productId: 0x0ce6, product: "DualSense Wireless Controller" }), hid({ usage: 2, productId: 0x0040, product: "Mouse" }), hid({ vendorId: 0x044f, productId: 1, usage: 4, product: "T.16000M" })]).map((c) => [c.brand, c.name])).toEqual([["Xbox", "Wireless Controller"], ["PlayStation", "DualSense Wireless Controller"], ["Thrustmaster", "T.16000M"]]);
  });
  test("Windows' own XInput copies don't count twice", () => { expect(controllersFrom([hid({ product: "Controller (XBOX 360 For Windows)", vendorId: 0x045e, productId: 0x028e }), hid({ product: "Controller (XBOX 360 For Windows)", vendorId: 0x045e, productId: 0x028e, interface: 2 })])).toHaveLength(1); });
  test("the button names fit the brand", () => { expect(padKind("Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)")).toBe("playstation"); expect(padKind("Xbox 360 Controller (XInput STANDARD GAMEPAD)")).toBe("xbox"); expect(padKind("Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)")).toBe("nintendo"); expect(padKind("Generic USB Joystick")).toBe("xbox"); });
  test("drift: how far a stick rests from its middle, not how it was moved", () => {
    const rest = Array.from({ length: 60 }, (_, i) => [0.06 + (i % 2) * 0.004, -0.02] as [number, number]); expect(driftOf(rest)).toBeCloseTo(0.0651, 2); expect(driftOf([[0, 0], [0, 0]])).toBeNull(); expect(driftOf([...rest, [0.9, 0]])).toBeNull();
  });
  test("roundness: a full turn that reaches the edge everywhere is a circle", () => {
    const turn = (r: (a: number) => number) => Array.from({ length: 360 }, (_, i) => { const a = (i * Math.PI) / 180; return [r(a) * Math.cos(a), r(a) * Math.sin(a)] as [number, number]; });
    expect(roundness(turn(() => 1))).toEqual({ average: 0, turn: 1 }); expect(roundness(turn(() => 1.1))!.average).toBeCloseTo(10, 1); expect(roundness(turn(() => 1).slice(0, 90))!.turn).toBeCloseTo(0.25, 1); expect(roundness([])).toEqual({ average: null, turn: 0 });
  });
});

describe("DualSense, after the Linux driver hid-playstation", () => {
  test("light on a cable: report 2 with the light's flag and three colors", () => {
    const { id, data } = dualSenseLight("#ff8000", false, 0); expect(id).toBe(0x02); expect(data).toHaveLength(47); expect(data[1] & 0x04).toBe(0x04); expect([data[44], data[45], data[46]]).toEqual([255, 128, 0]); expect(data[0]).toBe(0); // no flag for rumble: it isn't touched
  });
  test("over Bluetooth: report 0x31 with a checksum the controller accepts", () => {
    const { id, data } = dualSenseLight("#0000ff", true, 3); expect(id).toBe(0x31); expect(data).toHaveLength(77); expect(data[0]).toBe(0x30); expect(data[1]).toBe(0x10); expect(data[2 + 46]).toBe(255);
    const sum = crc32(new Uint8Array([0xa2, 0x31, ...data.subarray(0, 73)])); expect(new DataView(data.buffer).getUint32(73, true)).toBe(sum);
  });
  test("the checksum is the usual CRC-32", () => { expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926); });
  test("triggers: soft, stiff from a point on, or like a gun", () => {
    const none = dualSenseTrigger("both", "off", false, 0).data; expect([none[10], none[21]]).toEqual([0x05, 0x05]); expect(none[0] & 0x0c).toBe(0x0c);
    const right = dualSenseTrigger("right", "stiff", false, 0).data; expect(right[10]).toBe(0x01); expect(right[0] & 0x0c).toBe(0x04); expect(dualSenseTrigger("left", "gun", false, 0).data[21]).toBe(0x25);
  });
  test("battery from its input report, cable and Bluetooth", () => {
    const usb = new Uint8Array(63); usb[52] = 0x17; expect(readDualSense(0x01, new DataView(usb.buffer))).toEqual({ percent: 75, charging: true }); usb[52] = 0x0a; expect(readDualSense(0x01, new DataView(usb.buffer))).toEqual({ percent: 100, charging: false }); usb[52] = 0x20; expect(readDualSense(0x01, new DataView(usb.buffer))).toEqual({ percent: 100, charging: true });
    const bt = new Uint8Array(77); bt[53] = 0x03; expect(readDualSense(0x31, new DataView(bt.buffer))).toEqual({ percent: 35, charging: false }); expect(readDualSense(0x01, new DataView(new ArrayBuffer(9)))).toBeNull();
  });
});
