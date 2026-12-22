import { describe, expect, test } from "vitest";
import { allowHidDevice, pickHidDevice, isAppPage } from "../electron/device-policy.ts";

describe("allowHidDevice", () => {
  test("grants Wooting and G-Wolves devices to the app page", () => {
    expect(allowHidDevice({ deviceType: "hid", origin: "file://", device: { vendorId: 0x31e3 } })).toBe(true);
    expect(allowHidDevice({ deviceType: "hid", origin: "file://", device: { vendorId: 0x33e4 } })).toBe(true);
  });
  test("grants other brands too, so their keyboards and mice can be read when opened", () => {
    expect(allowHidDevice({ deviceType: "hid", origin: "file://", device: { vendorId: 0x046d } })).toBe(true);
  });
  test("never grants a security key", () => {
    expect(allowHidDevice({ deviceType: "hid", origin: "file://", device: { vendorId: 0x1050, collections: [{ usagePage: 0xf1d0 }] } as never })).toBe(false);
  });
  test("refuses requests from any page that is not the app itself", () => {
    expect(allowHidDevice({ deviceType: "hid", origin: "https://example.com", device: { vendorId: 0x31e3 } })).toBe(false);
  });
  test("refuses non-HID device types", () => {
    expect(allowHidDevice({ deviceType: "usb", origin: "file://", device: { vendorId: 0x31e3 } })).toBe(false);
  });
});

describe("pickHidDevice", () => {
  test("auto-selects the first supported device, no chooser", () => {
    expect(pickHidDevice([{ deviceId: "a", vendorId: 0x046d }, { deviceId: "b", vendorId: 0x33e4 }])).toBe("b");
  });
  test("returns empty string (cancel) when nothing supported is plugged in", () => {
    expect(pickHidDevice([{ deviceId: "a", vendorId: 0x046d }])).toBe("");
  });
});

describe("navigation", () => {
  const app = "file:///C:/hub/resources/app.asar/dist/index.html";
  test("only the hub's own page may load in the window: any other file would get the keyboard and mouse too", () => {
    expect(isAppPage(app, app)).toBe(true);
    expect(isAppPage(`${app}#x`, app)).toBe(true);
    expect(isAppPage("file:///C:/Users/someone/Downloads/other.html", app)).toBe(false);
    expect(isAppPage("https://example.com/", app)).toBe(false);
    expect(isAppPage("not a url", app)).toBe(false);
  });
});
