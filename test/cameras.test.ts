import { describe, expect, test } from "vitest";
import { cameraControls, cameraFrom, constraintFor, modesOf, sizesOf } from "../src/gear/cameras.ts";

// What Chromium reports for a Logitech C920.
const caps = { brightness: { min: 0, max: 255, step: 1 }, contrast: { min: 0, max: 255, step: 1 }, saturation: { min: 0, max: 255, step: 1 }, sharpness: { min: 0, max: 255, step: 1 }, colorTemperature: { min: 2000, max: 6500, step: 1 }, exposureTime: { min: 2.44, max: 5000, step: 1.22 }, focusDistance: { min: 0, max: 0.25, step: 0.005 }, zoom: { min: 100, max: 500, step: 1 }, pan: { min: -36000, max: 36000, step: 3600 }, tilt: { min: -36000, max: 36000, step: 3600 },
  exposureMode: ["continuous", "manual"], whiteBalanceMode: ["continuous", "manual"], focusMode: ["continuous", "manual"], width: { min: 1, max: 1920 }, height: { min: 1, max: 1080 }, frameRate: { min: 1, max: 30 }, deviceId: "x", groupId: "y", resizeMode: ["none", "crop-and-scale"] };
const now = { brightness: 128, contrast: 128, saturation: 128, sharpness: 128, colorTemperature: 4000, exposureTime: 156, focusDistance: 0, zoom: 100, pan: 0, tilt: 0, exposureMode: "continuous", whiteBalanceMode: "manual", focusMode: "continuous", width: 1280, height: 720, frameRate: 30 };

describe("cameras", () => {
  test("name, USB id and whether it is a real one", () => {
    expect(cameraFrom("HD Pro Webcam C920 (046d:082d)")).toEqual({ name: "HD Pro Webcam C920", usb: { vendorId: 0x046d, productId: 0x082d }, virtual: false });
    expect(cameraFrom("OBS Virtual Camera")).toEqual({ name: "OBS Virtual Camera", usb: null, virtual: true }); expect(cameraFrom("Integrated Camera (04f2:b6d9)").name).toBe("Integrated Camera");
  });
  test("shows only what this camera has, grouped the way people look for it", () => {
    const c = cameraControls(caps as never, now as never); expect(c.map((x) => x.id)).toEqual(["zoom", "pan", "tilt", "brightness", "contrast", "saturation", "sharpness", "exposureTime", "colorTemperature", "focusDistance"]);
    expect(cameraControls({ brightness: { min: 0, max: 0, step: 0 } } as never, {} as never)).toEqual([]); expect(new Set(c.map((x) => x.group))).toEqual(new Set(["Frame", "Picture", "Light", "Color", "Focus"]));
  });
  test("while the camera sets something by itself, its slider rests", () => { const c = cameraControls(caps as never, now as never); expect(c.find((x) => x.id === "exposureTime")!.locked).toBe(true); expect(c.find((x) => x.id === "colorTemperature")!.locked).toBe(false); });
  test("automatic or by hand", () => { expect(modesOf(caps as never, now as never)).toEqual([{ id: "focusMode", label: "Focus by itself", on: true, group: "Focus" }, { id: "exposureMode", label: "Exposure by itself", on: true, group: "Light" }, { id: "whiteBalanceMode", label: "White balance by itself", on: false, group: "Color" }]); expect(modesOf({ focusMode: ["manual"] } as never, {} as never)).toEqual([]); });
  test("a change is one setting, inside the camera's range and on its steps", () => {
    expect(constraintFor(caps as never, "zoom", 237.6)).toEqual({ advanced: [{ zoom: 238 }] }); expect(constraintFor(caps as never, "zoom", 9999)).toEqual({ advanced: [{ zoom: 500 }] }); expect(constraintFor(caps as never, "pan", 5000)).toEqual({ advanced: [{ pan: 3600 }] });
    expect(constraintFor(caps as never, "focusMode", true)).toEqual({ advanced: [{ focusMode: "continuous" }] }); expect(constraintFor(caps as never, "focusMode", false)).toEqual({ advanced: [{ focusMode: "manual" }] }); expect(constraintFor(caps as never, "torch", 1)).toBeNull(); expect(constraintFor(caps as never, "zoom", NaN)).toBeNull();
  });
  test("picture sizes up to what it can do", () => { expect(sizesOf(caps as never)).toEqual([[1920, 1080], [1280, 720], [640, 480]]); expect(sizesOf({ width: { max: 3840 }, height: { max: 2160 } } as never)[0]).toEqual([3840, 2160]); expect(sizesOf({} as never)).toEqual([]); });
});
