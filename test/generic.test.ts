// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { applyGeneric, bestInterface, genericKeyboard, genericMouse } from "../src/core/generic.ts";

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
