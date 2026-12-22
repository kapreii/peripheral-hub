import { describe, expect, test } from "vitest";
import { cameraAt, createCameraList } from "../electron/windows-cameras.ts";

const C920 = "\\\\?\\usb#vid_046d&pid_082d&mi_00#6&2f0a5b1&0&0000#{e5323777-f976-4f5b-9b55-b94699c46e44}\\global";
describe("cameras, from Windows' own list", () => {
  test("USB ids are in the path, the name is the device's", () => {
    expect(cameraAt(C920, "HD Pro Webcam C920")).toEqual({ name: "HD Pro Webcam C920", usb: { vendorId: 0x046d, productId: 0x082d } });
    expect(cameraAt("\\\\?\\swd#vcamdevapi#x#{e5323777}\\global", "Phone Camera")).toEqual({ name: "Phone Camera", usb: null }); expect(cameraAt(C920, " ")).toEqual({ name: "Camera", usb: { vendorId: 0x046d, productId: 0x082d } });
  });
  test("a computer where asking fails has no cameras, and says why once", async () => {
    const said: string[] = [], list = createCameraList(async () => { throw new Error("no"); }, (t) => said.push(t)); expect([await list(), await list()]).toEqual([[], []]); expect(said).toEqual(["cameras: no"]);
  });
  test("what is there is listed", async () => { expect(await createCameraList(async () => ({ interfaces: () => [C920], nameOf: () => "HD Pro Webcam C920" }), () => {})()).toHaveLength(1); });
});
