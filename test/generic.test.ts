// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { applyGeneric, bestInterface, genericKeyboard, genericMouse, keepsLeftClick } from "../src/core/generic.ts";

const mouse = (over = {}) => ({ name: "M", brand: "Razer", dpi: 800, pollingRateHz: 1000, supportedPollingRates: [125, 500, 1000], batteryPercent: 80, batteryState: "Discharging", firmware: ["1.2"], liftOffDistance: null, ...over }) as never;
const all = { setPollingRate: 1, setDpi: 1, setMotionSync: 1, setAngleSnapping: 1, setRippleControl: 1, setDebounceTime: 1, setLiftOffDistance: 1, setActiveDpiStage: 1 } as never;
const ids = (r: { controls: { id: string }[] }) => r.controls.map((c) => c.id);

describe("settings of other brands, through OpenMouse's drivers", () => {
  test("offers only what this mouse reports and its driver can set", () => {
    expect(ids(genericMouse(mouse(), all))).toEqual(["polling", "dpi"]);
    expect(ids(genericMouse(mouse({ motionSync: false, debounceMs: 4, liftOffDistance: "Low" }), all))).toEqual(["polling", "dpi", "lod", "motionSync", "debounce"]);
    expect(ids(genericMouse(mouse({ motionSync: false }), { setDpi: 1 } as never))).toEqual(["dpi"]);
  });
  test("respects the driver's own limits and read-only marks", () => {
    const r = genericMouse(mouse({ ui: { pollingReadOnly: true, dpiStageEditor: { minDpi: 50, maxDpi: 26000, stepDpi: 50, maxStages: 5 } } }), all);
    expect(r.controls).toEqual([{ id: "dpi", kind: "slider", label: "DPI", value: 800, min: 50, max: 26000, step: 50, unit: "DPI" }]);
    expect(ids(genericMouse(mouse({ ui: { settingsReady: false } }), all))).toEqual([]);
  });
  test("says the battery and firmware when known", () => {
    expect(genericMouse(mouse(), all).facts).toEqual(["Battery 80%", "Firmware 1.2"]);
  });
  const editor = { minDpi: 50, maxDpi: 26000, stepDpi: 50, maxStages: 5 };
  test("every DPI stage and how many there are, when the driver can edit them", () => {
    const c = { setDpi: 1, setActiveDpiStage: 1, setDpiStageValue: 1, setDpiStageCount: 1 } as never, s = { dpiStages: [400, 800, 1600], activeDpiStage: 1 };
    const r = genericMouse(mouse({ ...s, ui: { dpiStageEditor: editor } }), c);
    expect(ids(r)).toEqual(["stage", "stage:0", "stage:1", "stage:2", "stages"]);
    expect(r.controls[2]).toMatchObject({ label: "Stage 2 DPI", value: 800, min: 50, max: 26000 });
    expect(ids(genericMouse(mouse(s), c))).toEqual(["dpi", "stage"]); // no word about its limits: only what is certain
  });
  test("buttons, as long as a left click is left", () => {
    const c = { setButtonMapping: 1 } as never, b = { buttonMappings: { Left: "Left Click", Right: "Right Click", Back: "Back" }, buttonOptions: ["Left Click", "Right Click", "Back", "Disabled"] };
    const r = genericMouse(mouse(b), c).controls;
    expect(r.map((x) => [x.id, x.group])).toEqual([["button:Left", "Buttons"], ["button:Right", "Buttons"], ["button:Back", "Buttons"]]);
    expect(r.map((x) => !!(x as { locked?: boolean }).locked)).toEqual([true, false, false]);
    expect(keepsLeftClick(b as never, "Left", "Disabled")).toBe(false); expect(keepsLeftClick(b as never, "Right", "Disabled")).toBe(true);
    const two = { ...b, buttonMappings: { ...b.buttonMappings, Back: "Left Click" } };
    expect(keepsLeftClick(two as never, "Left", "Disabled")).toBe(true); expect(keepsLeftClick(two as never, "Left", "Left Click")).toBe(true);
    // Which button clicks left can't be told: then nothing about buttons is offered at all.
    expect(genericMouse(mouse({ buttonMappings: { A: "17", B: "18" }, buttonOptions: ["17", "18"] }), c).controls).toEqual([]);
    const fixed = { ...b, buttonMappings: { Left: "x", Right: "Right Click" }, fixedButtons: ["Left"] };
    expect(ids(genericMouse(mouse(fixed), c))).toEqual(["button:Right"]);
  });
  test("a change that would take the last left click never reaches the mouse", async () => {
    const calls: unknown[] = [], c = { setButtonMapping: async (...a: unknown[]) => { calls.push(a); } } as never;
    const s = { buttonMappings: { Left: "Left Click", Back: "Back" }, buttonOptions: [] } as never;
    await expect(applyGeneric(c, "button:Left", "Disabled", false, s)).rejects.toThrow(/left click/i);
    await expect(applyGeneric(c, "button:Left", "Disabled", false)).rejects.toThrow(/left click/i);
    await applyGeneric(c, "button:Back", "Forward", false, s); expect(calls).toEqual([["Back", "Forward"]]);
  });
  test("light: effect, color and brightness of each zone", async () => {
    const zone = { zone: "Logo", modes: ["Off", "Static"], mode: "Static", color: "#ff0000", color2: null, colorModes: ["Static"], dualColorModes: [], reactiveModes: [], speeds: [], speed: null, brightness: 50, brightnessLevels: [0, 50, 100] };
    const calls: { zone: string; mode: string; color: string; brightness: number }[] = [], c = { setLighting: async (l: never) => { calls.push(l); } } as never, s = mouse({ lighting: zone });
    const r = genericMouse(s, c).controls;
    expect(r.map((x) => [x.id, x.kind])).toEqual([["light:0:mode", "choice"], ["light:0:color", "color"], ["light:0:brightness", "steps"]]);
    await applyGeneric(c, "light:0:color", "#00ff00", false, s); await applyGeneric(c, "light:0:brightness", "100", false, s);
    expect(calls.map((x) => [x.zone, x.mode, x.color, x.brightness])).toEqual([["Logo", "Static", "#00ff00", 50], ["Logo", "Static", "#ff0000", 100]]);
    expect(ids(genericMouse(mouse({ lighting: { ...zone, writeOnly: true } }), c))).toEqual([]); // it can't say what it is set to
    expect(ids(genericMouse(mouse({ lighting: { ...zone, mode: "Off" } }), c))).toEqual(["light:0:mode", "light:0:brightness"]);
  });
  test("sensor angle and the drivers' plain switches", async () => {
    const calls: unknown[] = [], c = new Proxy({}, { get: (_t, k) => async (v: unknown) => { calls.push([k, v]); } }) as never;
    const r = genericMouse(mouse({ dpi: 0, supportedPollingRates: [], angleTuning: -5, longRangeMode: true, performanceMode: false, ui: { angleTuningRange: { min: -20, max: 20 } } }), c);
    expect(ids(r)).toEqual(["angle", "longRange", "performance"]); expect(r.controls[0]).toMatchObject({ min: -20, max: 20, value: -5 });
    await applyGeneric(c, "angle", "7", false); await applyGeneric(c, "longRange", "on", false); await applyGeneric(c, "stage:2", "900", false); await applyGeneric(c, "stages", "4", false);
    expect(calls).toEqual([["setAngleTuning", 7], ["setLongRangeMode", false], ["setDpiStageValue", 2, 900].slice(0, 2), ["setDpiStageCount", 4]]);
  });
  test("keyboards: polling, brightness, effects and profiles", () => {
    const r = genericKeyboard({ name: "K", brand: "X", firmware: [], firmwareVersion: "3", activeProfile: 1, profileCount: 3, profileNames: [null, "Game", null], pollingRateHz: 1000, supportedPollingRates: [1000, 8000], brightness: { value: 2, min: 0, max: 5 }, lightingEffects: [{ id: "a", label: "Off" }], lightingEffect: "a" } as never,
      { setPollingRate: 1, setBrightness: 1, setLightingEffect: 1, setActiveProfile: 1 } as never);
    expect(ids(r)).toEqual(["polling", "profile", "brightness", "effect"]);
    expect(r.controls[1]).toMatchObject({ value: "1", options: [["0", "Profile 1"], ["1", "Game"], ["2", "Profile 3"]] });
  });
  test("a change goes to the matching setter", async () => {
    const calls: unknown[] = [];
    const c = new Proxy({}, { get: (_t, k) => async (v: unknown) => { calls.push([k, v]); } }) as never;
    await applyGeneric(c, "dpi", "1600", false); await applyGeneric(c, "motionSync", "on", true); await applyGeneric(c, "lod", "High", false); await applyGeneric(c, "profile", "2", false);
    expect(calls).toEqual([["setDpi", 1600], ["setMotionSync", true], ["setLiftOffDistance", "High"], ["setActiveProfile", 2]]);
    await expect(applyGeneric(c, "dpi", "", false)).rejects.toThrow(/number/i);
  });
  test("of a device's interfaces it takes the one the driver rates best", () => {
    const [a, b, other] = [{ vendorId: 1, productId: 2, n: 1 }, { vendorId: 1, productId: 2, n: 5 }, { vendorId: 1, productId: 3, n: 9 }] as never[];
    expect(bestInterface([a, b, other], { vendorId: 1, productId: 2 }, (d) => (d as never as { n: number }).n)).toBe(b);
    expect(bestInterface([a], { vendorId: 1, productId: 2 }, () => 0)).toBeNull();
  });
});

test("the whole way through a real driver: find it, read it, change it", async () => {
  const drivers = await import("@openmouse/protocol/drivers");
  const { FakeLycan } = await import("./fixtures/fake-lycan.ts");
  const report = [{ reportId: 8, items: [{ reportSize: 8, reportCount: 16 }] }];
  const mouse = new FakeLycan() as unknown as HIDDevice & { memory: Uint8Array };
  Object.defineProperty(mouse, "productId", { value: 0x4719 });
  Object.assign(mouse, { collections: [{ usagePage: 0xff02, usage: 1, featureReports: [], inputReports: report, outputReports: report, children: [] }] });
  mouse.memory[0] = 1; mouse.memory[2] = 1; mouse.memory[4] = 0;
  const handle = bestInterface([mouse], mouse, (d) => drivers.clientSupportScore(d));
  expect(handle).toBe(mouse);
  const client = drivers.createSupportedClient(handle!)! as never as { open(): Promise<void>; readStatus(): Promise<never> };
  await client.open();
  const read = genericMouse(await client.readStatus(), client as never);
  expect(read.controls.find((c) => c.id === "polling")).toMatchObject({ value: 1000 });
  await applyGeneric(client as never, "polling", "500", false);
  expect(genericMouse(await client.readStatus(), client as never).controls.find((c) => c.id === "polling")).toMatchObject({ value: 500 });
}, 20000);
