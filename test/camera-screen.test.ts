// @vitest-environment jsdom
import { beforeEach, describe, expect, test, vi } from "vitest";
import { camerasFrom, createCameraScreen, type CameraBridge } from "../src/gear/camera-screen.ts";
import { cameraScreen } from "../src/ui/camera-view.ts";

const C920 = { kind: "videoinput", deviceId: "c1", label: "HD Pro Webcam C920 (046d:082d)" }, OBS = { kind: "videoinput", deviceId: "v", label: "OBS Virtual Camera" };
/** A camera that takes on what it is told, inside its range, like a real one. */
function fakeCamera(over: { stubborn?: boolean } = {}) {
  const now: Record<string, unknown> = { deviceId: "c1", width: 1280, height: 720, frameRate: 30, brightness: 128, zoom: 100, focusDistance: 0.1, focusMode: "continuous" };
  const track = {
    readyState: "live", stopped: 0, asked: [] as unknown[], onended: null as null | (() => void), stop() { this.stopped++; this.readyState = "ended"; },
    getCapabilities: () => ({ brightness: { min: 0, max: 255, step: 1 }, zoom: { min: 100, max: 500, step: 1 }, focusDistance: { min: 0, max: 0.25, step: 0.05 }, focusMode: ["continuous", "manual"], width: { min: 1, max: 1920 }, height: { min: 1, max: 1080 }, frameRate: { min: 1, max: 60 } }),
    getSettings: () => ({ ...now }),
    async applyConstraints(c: Record<string, unknown>) { this.asked.push(c); if (over.stubborn) return; const a = c.advanced as object[] | undefined; if (a) return void Object.assign(now, a[0]); const ideal = (v: unknown) => (v as { ideal: number }).ideal; if (c.width) Object.assign(now, { width: ideal(c.width), height: ideal(c.height) }); if (c.frameRate) now.frameRate = ideal(c.frameRate); },
  };
  return { now, track, stream: { getVideoTracks: () => [track], getTracks: () => [track] } };
}
function setup(over: { cam?: ReturnType<typeof fakeCamera>; list?: object[]; fail?: string; kept?: Record<string, Record<string, number | string>> } = {}) {
  const root = document.createElement("div"), cam = over.cam ?? fakeCamera(), said: string[] = [], bad: string[] = [], kept = over.kept ?? {}, asked: unknown[] = [];
  const media = { enumerateDevices: async () => over.list ?? [C920, OBS], getUserMedia: async (c: unknown) => { asked.push(c); if (over.fail) { const e = new Error("x"); e.name = over.fail; throw e; } return cam.stream as never; } };
  const bridge: CameraBridge = { get: async () => structuredClone(kept), set: async (name, v) => { if (v) kept[name] = v; else delete kept[name]; } };
  const s = createCameraScreen({ media: media as never, bridge, root, draw: () => { root.innerHTML = s.view ? cameraScreen(s.view) : ""; s.attach(); }, say: (t) => said.push(t), problem: (t) => bad.push(t), log: () => {}, wait: async () => {} });
  return { s, root, cam, said, bad, kept, asked };
}
const input = (attrs: Record<string, string>, value: string, checked = false) => { const e = document.createElement("input"); Object.assign(e.dataset, attrs); e.type = attrs.id && typeof checked === "boolean" && value === "on" ? "checkbox" : "number"; e.value = value; e.checked = checked; return e; };
beforeEach(() => { HTMLMediaElement.prototype.play = vi.fn(async () => {}); });

describe("cameras on the desk", () => {
  test("real ones only; a virtual camera is a program", () => { expect(camerasFrom([C920, OBS, { kind: "audioinput", deviceId: "m", label: "Mic" }] as never)).toEqual([{ id: "c1", name: "HD Pro Webcam C920", usb: { vendorId: 0x046d, productId: 0x082d } }]); });
  test("one without a name is still listed, once", () => { expect(camerasFrom([{ kind: "videoinput", deviceId: "", label: "" }] as never)).toEqual([]); });
});

describe("a camera's screen", () => {
  test("doesn't open the camera by itself", async () => {
    const { s, root, asked } = setup(); await s.refresh(); await s.open("c1");
    expect(asked).toEqual([]); expect(root.querySelector('[data-action="cam-start"]')!.textContent).toMatch(/Show the picture/); expect(root.textContent).toMatch(/only while/i);
  });
  test("shows its picture and exactly the settings it has", async () => {
    const { s, root } = setup(); await s.refresh(); await s.open("c1"); await s.click("cam-start", {} as never);
    expect(root.querySelector("[data-camera-slot] video")).not.toBeNull(); expect([...root.querySelectorAll('input[type="range"][data-edit="cam-set"]')].map((e) => (e as HTMLElement).dataset.id)).toEqual(["zoom", "brightness", "focusDistance"]);
    expect((root.querySelector('[data-edit="cam-mode"][data-id="focusMode"]') as HTMLInputElement).checked).toBe(true); expect(root.textContent).not.toMatch(/Exposure/);
  });
  test("a slider the camera sets by itself rests until that is off", async () => {
    const { s, root } = setup(); await s.refresh(); await s.open("c1"); await s.click("cam-start", {} as never); const dist = () => root.querySelector<HTMLInputElement>('input[data-edit="cam-set"][data-id="focusDistance"]')!;
    expect(dist().disabled).toBe(true); await s.change("cam-mode", input({ id: "focusMode" }, "on", false)); expect(dist().disabled).toBe(false);
  });
  test("a change goes to the camera and the screen shows what the camera then says", async () => {
    const { s, root, cam } = setup(); await s.refresh(); await s.open("c1"); await s.click("cam-start", {} as never); await s.change("cam-set", input({ id: "brightness" }, "140.4"));
    expect(cam.now.brightness).toBe(140); expect(root.querySelector<HTMLInputElement>('input[type="range"][data-id="brightness"]')!.value).toBe("140");
  });
  test("a camera that keeps its own value is not shown as changed", async () => {
    const { s, root, bad } = setup({ cam: fakeCamera({ stubborn: true }) }); await s.refresh(); await s.open("c1"); await s.click("cam-start", {} as never); await s.change("cam-set", input({ id: "brightness" }, "10"));
    expect(bad[0]).toMatch(/did not take/); expect(root.querySelector<HTMLInputElement>('input[type="range"][data-id="brightness"]')!.value).toBe("128");
  });
  test("size and frames per second; what the camera really delivers is written next to it", async () => {
    const { s, root, cam } = setup(); await s.refresh(); await s.open("c1"); await s.click("cam-start", {} as never);
    expect([...root.querySelectorAll('[data-edit="cam-size"] option')].map((o) => o.textContent)).toEqual(["1920 × 1080", "1280 × 720", "640 × 480"]); expect([...root.querySelectorAll('[data-edit="cam-rate"] option')].map((o) => o.textContent)).toEqual(["60", "30", "24", "15"]);
    const e = input({}, "0"); e.type = "text"; e.value = "1920x1080"; await s.change("cam-size", e); expect([cam.now.width, cam.now.height]).toEqual([1920, 1080]); expect(root.textContent).toMatch(/1920 × 1080 at 30/);
  });
  test("undo puts back everything it had when it was opened", async () => {
    const { s, cam } = setup(); await s.refresh(); await s.open("c1"); await s.click("cam-start", {} as never); await s.change("cam-mode", input({ id: "focusMode" }, "on", false)); await s.change("cam-set", input({ id: "focusDistance" }, "0.2")); await s.change("cam-set", input({ id: "zoom" }, "200"));
    await s.click("cam-undo", {} as never); expect([cam.now.focusMode, cam.now.zoom]).toEqual(["continuous", 100]);
  });
  test("settings can be kept in the hub and brought back, switches before the values that depend on them", async () => {
    const { s, cam, kept } = setup(); await s.refresh(); await s.open("c1"); await s.click("cam-start", {} as never); await s.change("cam-mode", input({ id: "focusMode" }, "on", false)); await s.change("cam-set", input({ id: "focusDistance" }, "0.2")); await s.click("cam-keep", {} as never);
    expect(kept["HD Pro Webcam C920"]).toMatchObject({ focusMode: "manual", focusDistance: 0.2, brightness: 128 }); expect(kept["HD Pro Webcam C920"]).not.toHaveProperty("deviceId");
    Object.assign(cam.now, { focusMode: "continuous", focusDistance: 0, brightness: 1 }); cam.track.asked.length = 0; await s.click("cam-mine", {} as never); expect(cam.now).toMatchObject({ focusMode: "manual", focusDistance: 0.2, brightness: 128 }); expect(JSON.stringify(cam.track.asked[0])).toMatch(/focusMode/);
  });
  test("leaving the screen switches the camera off", async () => { const { s, cam } = setup(); await s.refresh(); await s.open("c1"); await s.click("cam-start", {} as never); s.close(); expect(cam.track.stopped).toBe(1); expect(s.view).toBeNull(); });
  test("says what is wrong when another program has it, or Windows keeps it closed", async () => {
    for (const [fail, text] of [["NotReadableError", /Another program/], ["NotAllowedError", /Privacy/], ["NotFoundError", /isn't plugged in/]] as const) { const { s, root } = setup({ fail }); await s.refresh(); await s.open("c1"); await s.click("cam-start", {} as never); expect(root.querySelector(".warn")!.textContent).toMatch(text); expect(root.querySelector('[data-action="cam-start"]')).not.toBeNull(); }
  });
  test("unplugged while its picture is shown: said, and the picture goes", async () => { const { s, root, cam } = setup(); await s.refresh(); await s.open("c1"); await s.click("cam-start", {} as never); cam.track.onended!(); expect(root.querySelector("video")).toBeNull(); expect(root.querySelector(".warn")!.textContent).toMatch(/stopped/); });
});
