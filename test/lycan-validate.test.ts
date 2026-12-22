import { describe, expect, test } from "vitest";
import { validateLycanEdit, type LycanState } from "../src/drivers/lycan/validate.ts";

const DEFAULT: LycanState = {
  bindings: ["left", "right", "middle", "back", "forward"],
  stageCount: 4,
};

const ok = (edit: Parameters<typeof validateLycanEdit>[0], state = DEFAULT) =>
  expect(validateLycanEdit(edit, state)).toBeNull();
const bad = (edit: Parameters<typeof validateLycanEdit>[0], pattern: RegExp, state = DEFAULT) =>
  expect(validateLycanEdit(edit, state)).toMatch(pattern);

describe("polling rate", () => {
  test.each([125, 250, 500, 1000, 2000, 4000, 8000])("%i Hz is allowed", (hz) => ok({ kind: "polling", hz }));
  test("300 Hz is refused", () => bad({ kind: "polling", hz: 300 }, /polling/i));
});

describe("sleep time", () => {
  test("30 s and 600 s are the limits", () => {
    ok({ kind: "sleep", seconds: 30 });
    ok({ kind: "sleep", seconds: 600 });
  });
  test("below 30 s is refused", () => bad({ kind: "sleep", seconds: 20 }, /30.*600/));
  test("above 600 s is refused", () => bad({ kind: "sleep", seconds: 610 }, /30.*600/));
  test("the mouse stores 10 s steps, so 35 s is refused", () => bad({ kind: "sleep", seconds: 35 }, /10/));
});

describe("sensor angle", () => {
  test("-30 to +30 in whole degrees", () => {
    ok({ kind: "angle", degrees: -30 });
    ok({ kind: "angle", degrees: 30 });
  });
  test("31 is refused", () => bad({ kind: "angle", degrees: 31 }, /-30.*30/));
  test("half degrees are refused", () => bad({ kind: "angle", degrees: 1.5 }, /whole/i));
});

describe("sensor center position", () => {
  test("-100 to 101", () => {
    ok({ kind: "sensorPos", value: -100 });
    ok({ kind: "sensorPos", value: 101 });
  });
  test("102 is refused", () => bad({ kind: "sensorPos", value: 102 }, /-100.*101/));
});

describe("DPI", () => {
  test.each([400, 800, 1600, 3200, 6400, 10000, 20000, 40000])("%i DPI is allowed", (dpi) =>
    ok({ kind: "dpiStage", stage: 0, x: dpi, y: dpi }));
  test("40001 DPI is refused", () => bad({ kind: "dpiStage", stage: 0, x: 40001, y: 40001 }, /40000/));
  test("the 8th stage does not exist", () => bad({ kind: "dpiStage", stage: 7, x: 800, y: 800 }, /stage/i));
  test("cannot activate a stage beyond the stage count", () => bad({ kind: "activeStage", stage: 4 }, /stage/i));
});

describe("lift-off", () => {
  test("1.6 mm is a level", () => ok({ kind: "lod", mm: 1.6 }));
  test("1.0 mm is not a level", () => bad({ kind: "lod", mm: 1.0 }, /lift-off/i));
});

describe("Left Click can never be fully unbound", () => {
  test("unbinding the only Left Click is refused", () =>
    bad({ kind: "button", button: "left", action: "disabled" }, /Left Click/));

  test("rebinding the only Left Click to something else is refused", () =>
    bad({ kind: "button", button: "left", action: "back" }, /Left Click/));

  test("once another button is Left Click, the original may change", () => {
    const state: LycanState = { ...DEFAULT, bindings: ["left", "left", "middle", "back", "forward"] };
    ok({ kind: "button", button: "left", action: "dpiCycle" }, state);
  });

  test("an unreadable binding table blocks every button change", () => {
    const state: LycanState = { ...DEFAULT, bindings: null };
    bad({ kind: "button", button: "forward", action: "dpiUp" }, /read/i, state);
  });

  test("other buttons can change freely while Left Click stays", () =>
    ok({ kind: "button", button: "forward", action: "dpiUp" }));
});

describe("settings added in 0.7", () => {
  const st = { bindings: ["left", "right", "middle", "back", "forward"] as never, stageCount: 3 };
  const v = (e: unknown) => validateLycanEdit(e as never, st);
  test("limits come from mouse.xyz's own configuration", () => {
    expect([v({ kind: "debounce", press: 0, release: 40 }), v({ kind: "debounce", press: 30, release: 0 })]).toEqual([null, null]);
    expect(v({ kind: "debounce", press: 31, release: 10 })).toMatch(/0 to 30/);
    expect(v({ kind: "debounce", press: 3, release: 41 })).toMatch(/0 to 40/);
    expect([v({ kind: "wheelDebounce", ms: 245 }), v({ kind: "wheelDebounce", ms: 246 })]).toEqual([null, expect.stringMatching(/245/)]);
    expect([v({ kind: "stageCount", count: 7, active: 0 }), v({ kind: "stageCount", count: 8, active: 0 }), v({ kind: "stageCount", count: 0, active: 0 })].map((x) => x === null)).toEqual([true, false, false]);
  });
  test("malformed or read-only button actions are refused", () => {
    for (const action of ["fire:5:3", "fire:10:0", "key:0:0", "key:300:4", "media:70000", "other:6:1", "nonsense"]) expect(v({ kind: "button", button: "back", action }), action).not.toBeNull();
    for (const action of ["fire:10:3", "key:1:6", "media:233", "scrollUp", "pollingCycle"]) expect(v({ kind: "button", button: "back", action }), action).toBeNull();
  });
  test("no new action can replace the last Left Click", () => {
    for (const action of ["fire:10:3", "key:1:6", "media:233", "scrollUp"]) expect(v({ kind: "button", button: "left", action })).toMatch(/Left Click/);
  });
});
