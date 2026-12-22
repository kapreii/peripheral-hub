import { describe, expect, test } from "vitest";
import { brightnessRaw, keyboardData, rgbLayersFor } from "../src/drivers/wooting/keyboard-data.ts";

const status = { firmwareVersion: "2.13.0", activeProfile: 1, profileCount: 4, profileNames: ["main", "fps", null, null],
  analogProfile: { actuationMm: 4, profileFields: [{ field: 3, value: 0 }] } };

describe("keyboardData", () => {
  test("maps per-key actuation overrides by matrix index", () => {
    const d = keyboardData({ status: status as never, perKeyActuation: { overrides: [{ key: 0x20, actuationRaw: 0, actuationMm: 1 }], raw: new Uint8Array() } });
    expect(d.actuation).toEqual({ 0x20: 1 });
    expect(d.baseActuationMm).toBe(4);
  });

  test("maps Rapid Trigger groups to each key", () => {
    const groups = [{ keys: [0x61, 0x63], enabled: true, config: { primarySensitivityMm: 0.3, continuousMode: true } }];
    const d = keyboardData({ status: status as never, perKeyRapid: { mode: "full", groups, raw: new Uint8Array() } as never });
    expect(d.rapid[0x61]).toEqual({ enabled: true, sensitivityMm: 0.3, continuous: true });
    expect(d.rapid[0x63]).toEqual({ enabled: true, sensitivityMm: 0.3, continuous: true });
  });

  test("maps the five advanced-key kinds and skips anything else", () => {
    const combos = [
      { keyIndex: 0x61, layer: 0, kind: "socd", secondaryKeyIndex: 0x63, socdMode: 4, inputBothWhenBottomedOut: false },
      { keyIndex: 0xab, layer: 0, kind: "toggleKey", secondaryKeyIndex: null, socdMode: null, inputBothWhenBottomedOut: null },
      { keyIndex: 0x22, layer: 0, kind: "unknown", secondaryKeyIndex: null, socdMode: null, inputBothWhenBottomedOut: null },
    ];
    const d = keyboardData({ status: status as never, akc: { combos } as never });
    expect(d.akc).toEqual([
      { kind: "socd", key: 0x61, layer: 0, secondaryKey: 0x63, socdMode: 4, inputBoth: false },
      { kind: "toggleKey", key: 0xab, layer: 0, secondaryKey: null, socdMode: null, inputBoth: null },
    ]);
  });

  test("RGB brightness is shown as a percentage of the 0-255 raw value", () => {
    const d = keyboardData({ status: status as never, rgbCore: { base: { brightness: 255 }, legacy: null, layers: [{ kind: "wave" }], raw: new Uint8Array() } as never });
    expect(d.rgb).toEqual({ brightness: 100, effect: "wave", color: null });
  });

  test("no effect layer is Static, and Analog bomb is an effect of its own", () => {
    const of = (layers: unknown[]) => keyboardData({ status: status as never, rgbCore: { base: { brightness: 64 }, layers } as never }).rgb;
    expect(of([])).toEqual({ brightness: 25, effect: "static", color: null });
    expect(of([{ kind: "analogBomb", baseBrightness: 127, useAnalogCurve: false }])?.effect).toBe("analogBomb");
  });

  test("anything not read stays unknown instead of looking empty", () => {
    const d = keyboardData({ status: status as never });
    expect([d.akc, d.rgb, d.layers]).toEqual([null, null, null]);
    expect(d.profileNames).toEqual(["main", "fps", null, null]);
    expect(d.activeProfile).toBe(1);
  });
});

describe("profile slots", () => {
  test("the board's own count decides, also when a name could not be read", () => {
    const d = keyboardData({ status: { ...status, profileNames: ["main"] } as never, slots: 2 });
    expect([d.profileNames, d.canAddProfiles]).toEqual([["main", null], true]);
  });
  test("older firmware keeps the names it has and can't add any", () => {
    const d = keyboardData({ status: status as never, slots: null });
    expect([d.profileNames, d.canAddProfiles]).toEqual([["main", "fps", null, null], false]);
  });
});

describe("Tachyon", () => {
  test("is KBase field 5 of the active profile", () => {
    const on = { ...status, analogProfile: { actuationMm: 4, profileFields: [{ field: 3, value: 0 }, { field: 5, value: 1 }] } };
    expect(keyboardData({ status: on as never }).tachyon).toBe(true);
  });
  test("the flag with a mode of 0 is off, as the keyboard runs it; a mode above 0 is on", () => {
    const read = (mode: number) => keyboardData({ status: { ...status, analogProfile: { actuationMm: 4, profileFields: [{ field: 5, value: 1 }, { field: 9, value: mode }] } } as never }).tachyon;
    expect([read(0), read(1), read(3)]).toEqual([false, true, true]);
  });
  test("an absent field 5 is off (protobuf leaves out false)", () => {
    expect(keyboardData({ status: status as never }).tachyon).toBe(false);
  });
  test("unknown when the profile itself could not be read", () => {
    expect(keyboardData({ status: { ...status, analogProfile: null } as never }).tachyon).toBeNull();
  });
});

describe("RGB writes", () => {
  test("percent back to raw", () => {
    expect([brightnessRaw(100), brightnessRaw(25), brightnessRaw(0)]).toEqual([255, 64, 0]);
  });
  test("Static is written as no effect at all, as Wootility does", () => {
    expect(rgbLayersFor("static")).toEqual([]);
  });
  test("other effects use Wootility's defaults", () => {
    expect(rgbLayersFor("wave")[0].kind).toBe("wave");
  });
});

test("release sensitivity, key colors, effect options and tick rate", () => {
  const colors = Array.from({ length: 6 }, () => Array(21).fill(0)); colors[1][0] = 0xf800;
  const d = keyboardData({ status: { ...status, analogProfile: { actuationMm: 4, profileFields: [{ field: 6, value: 2 }] } } as never, colors,
    rgbCore: { base: { brightness: 255 }, layers: [{ kind: "wave", color: 2, speed: 9, direction: 1 }] } as never,
    perKeyRapid: { groups: [{ keys: [5], enabled: true, config: { primarySensitivityMm: 0.3, secondarySensitivityMm: 0.6, continuousMode: false } }] } as never });
  expect(d.rapid[5].releaseMm).toBe(0.6);
  expect(d.colors![0x20]).toBe("#ff0000");
  expect(d.effectLayer).toMatchObject({ speed: 9, direction: 1 });
  expect(d.tickRate).toBe(2);
});
