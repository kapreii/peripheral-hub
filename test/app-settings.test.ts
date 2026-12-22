import { describe, expect, test } from "vitest";
import { DEFAULTS, fits, merge, parse, keepsRunning, startsHidden, STARTUP_ARG } from "../electron/app-settings.ts";

describe("the program's own settings", () => {
  test("a first start: the X quits, nothing starts by itself", () => {
    expect(parse(null)).toEqual(DEFAULTS);
    expect(DEFAULTS).toMatchObject({ closeToTray: false, startHidden: false });
  });
  test("a damaged or foreign file falls back instead of stopping the program", () => {
    for (const bad of ["", "{", "null", "[]", "3", '"x"']) expect(parse(bad), bad).toEqual(DEFAULTS);
    expect(parse('{"closeToTray":"yes","startHidden":1,"ground":"red;}","bounds":{"width":"x"},"extra":5}')).toEqual(DEFAULTS);
  });
  test("what was saved comes back", () => {
    const s = merge(DEFAULTS, { closeToTray: true, ground: "#101a12", bounds: { x: 5, y: -8, width: 1340, height: 920 } });
    expect(parse(JSON.stringify(s))).toEqual(s);
  });
  test("a change touches only known settings of the right kind", () => {
    expect(merge(DEFAULTS, { closeToTray: true, openAtLogin: true, __proto__: { x: 1 }, startHidden: "true" } as never)).toEqual({ ...DEFAULTS, closeToTray: true });
    for (const junk of [null, 3, "x", []]) expect(merge(DEFAULTS, junk as never)).toEqual(DEFAULTS);
  });
});

describe("starting and closing", () => {
  test("started by Windows with 'hidden' on: no window. Started by you: always a window", () => {
    expect(startsHidden(["hub.exe", STARTUP_ARG], { ...DEFAULTS, startHidden: true })).toBe(true);
    expect(startsHidden(["hub.exe", STARTUP_ARG], DEFAULTS)).toBe(false);
    expect(startsHidden(["hub.exe"], { ...DEFAULTS, startHidden: true })).toBe(false);
  });
  test("closing the last window ends the program unless you asked it to stay, and Quit always ends it", () => {
    expect(keepsRunning({ ...DEFAULTS, closeToTray: true }, false)).toBe(true);
    expect(keepsRunning({ ...DEFAULTS, closeToTray: true }, true)).toBe(false);
    expect(keepsRunning(DEFAULTS, false)).toBe(false);
  });
  test("the window comes back where it was, but only if a screen still shows its title bar", () => {
    const screens = [{ x: 0, y: 0, width: 1920, height: 1040 }, { x: 1920, y: 0, width: 2560, height: 1400 }];
    expect(fits({ x: 100, y: 50, width: 1340, height: 920 }, screens)).toBe(true);
    expect(fits({ x: 2200, y: 0, width: 1340, height: 920 }, screens)).toBe(true);
    expect(fits({ x: 5000, y: 50, width: 1340, height: 920 }, screens)).toBe(false);
    expect(fits({ x: 100, y: -500, width: 1340, height: 920 }, screens)).toBe(false);
  });
});
