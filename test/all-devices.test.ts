import { describe, expect, test } from "vitest";
import { listDevices, type RawHid } from "../src/core/all-devices.ts";

const raw = (vendorId: number, productId: number, usagePage: number, usage: number, product: string, manufacturer = "", iface = 0): RawHid =>
  ({ vendorId, productId, usagePage, usage, product, manufacturer, interface: iface });

describe("every keyboard and mouse, any brand", () => {
  test("names brand and kind from what the device says about itself", () => {
    const list = listDevices([
      raw(0x1532, 0x00b7, 1, 2, "Razer DeathAdder V3 Pro", "Razer", 0), raw(0x1532, 0x00b7, 1, 6, "Razer DeathAdder V3 Pro", "Razer", 1),
      raw(0x3434, 0x0b10, 1, 6, "Keychron Q1 HE", "Keychron", 0), raw(0x3434, 0x0b10, 1, 2, "Keychron Q1 HE", "Keychron", 2),
    ]);
    expect(list.map((d) => [d.kind, d.brand, d.name])).toEqual([["keyboard", "Keychron", "Q1 HE"], ["mouse", "Razer", "DeathAdder V3 Pro"]]);
  });
  test("a gaming mouse that also exposes a keyboard is still a mouse: its first interface decides", () => {
    expect(listDevices([raw(0x046d, 0xc539, 1, 6, "USB Receiver", "Logitech", 1), raw(0x046d, 0xc539, 1, 2, "USB Receiver", "Logitech", 0)])[0].kind).toBe("mouse");
  });
  test("a name that says what it is wins over interface order", () => {
    expect(listDevices([raw(9, 1, 1, 6, "Gaming Mouse", "", 0), raw(9, 1, 1, 2, "Gaming Mouse", "", 1)])[0].kind).toBe("mouse");
    expect(listDevices([raw(9, 2, 1, 2, "Mechanical Keyboard", "", 0), raw(9, 2, 1, 6, "Mechanical Keyboard", "", 1)])[0].kind).toBe("keyboard");
  });
  test("a nameless device still gets a useful name", () => {
    expect(listDevices([raw(0x046d, 0xc08b, 1, 2, "", "", 0)])[0]).toMatchObject({ brand: "Logitech", name: "mouse", id: "046d:c08b" });
    expect(listDevices([raw(0x1234, 0x0001, 1, 6, "", "", 0)])[0]).toMatchObject({ brand: "", name: "Keyboard 1234:0001" });
  });
  test("headsets, light controllers and gamepads are left out", () => {
    expect(listDevices([raw(1, 1, 0x0c, 1, "Headset"), raw(1, 2, 0xff00, 1, "RGB controller"), raw(1, 3, 1, 5, "Gamepad")])).toEqual([]);
  });
  test("the brand is not repeated in the name, whatever its capitals", () => {
    expect(listDevices([raw(9, 9, 1, 6, "CORSAIR K70 RGB", "Corsair", 0)])[0]).toMatchObject({ brand: "Corsair", name: "K70 RGB" });
  });
});
