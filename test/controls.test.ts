import { describe, expect, test } from "vitest";
import { editFromControl } from "../src/ui/controls.ts";
import type { LycanSnapshot } from "../src/drivers/lycan/client.ts";

const mouse: LycanSnapshot = {
  pollingHz: 2000, sleepSeconds: 90, angle: 0, sensorPos: 0, spdt: { left: false, right: true },
  longRange: false, lodMm: 1.2, stageCount: 2, activeStage: 0, stages: [{ x: 800, y: 800 }, { x: 3200, y: 3200 }],
  bindings: ["left", "right", "middle", "back", "forward"],
  debounce: { press: 5, release: 10 }, wheelDebounce: 15, motionSync: false, angleSnap: false, competitive: false,
};
const c = (edit: string, value: string, extra: Record<string, string> = {}, checked = false) =>
  editFromControl({ edit, ...extra }, value, checked, mouse);

describe("mouse controls", () => {
  test("polling", () => expect(c("polling", "8000")).toEqual({ kind: "polling", hz: 8000 }));
  test("sleep", () => expect(c("sleep", "300")).toEqual({ kind: "sleep", seconds: 300 }));
  test("angle", () => expect(c("angle", "-5")).toEqual({ kind: "angle", degrees: -5 }));
  test("sensor center", () => expect(c("sensorPos", "101")).toEqual({ kind: "sensorPos", value: 101 }));
  test("lift-off", () => expect(c("lod", "1.4")).toEqual({ kind: "lod", mm: 1.4 }));
  test("left SPDT keeps the right SPDT as it is", () =>
    expect(c("spdtLeft", "on", {}, true)).toEqual({ kind: "spdt", left: true, right: true }));
  test("long distance", () => expect(c("longRange", "on", {}, true)).toEqual({ kind: "longRange", on: true }));
  test("DPI writes X and Y together", () =>
    expect(c("dpi", "6400", { stage: "1" })).toEqual({ kind: "dpiStage", stage: 1, x: 6400, y: 6400 }));
  test("the DPI slider sends the DPI it shows, not its position", () =>
    expect(c("dpi", "1000", { stage: "1", scale: "dpi" })).toEqual({ kind: "dpiStage", stage: 1, x: 40000, y: 40000 }));
  test("active stage", () => expect(c("activeStage", "1")).toEqual({ kind: "activeStage", stage: 1 }));
  test("button binding", () =>
    expect(c("button", "dpiUp", { button: "forward" })).toEqual({ kind: "button", button: "forward", action: "dpiUp" }));
  test("a stepped polling slider maps its position to a rate", () =>
    expect(c("polling", "6", { values: "125,250,500,1000,2000,4000,8000" })).toEqual({ kind: "polling", hz: 8000 }));
  test("a stepped lift-off slider maps its position to a level", () =>
    expect(c("lod", "3", { values: "0.7,0.9,1.2,1.4,1.6" })).toEqual({ kind: "lod", mm: 1.4 }));
  test("an empty number box is ignored", () => expect(c("sleep", "")).toBeNull());
});

test("the newer mouse settings", () => {
  const e = (data: Record<string, string>, v = "", on = false) => editFromControl(data, v, on, mouse);
  expect(e({ edit: "debouncePress" }, "7")).toEqual({ kind: "debounce", press: 7, release: 10 });
  expect(e({ edit: "debounceRelease" }, "20")).toEqual({ kind: "debounce", press: 5, release: 20 });
  expect(e({ edit: "wheelDebounce" }, "30")).toEqual({ kind: "wheelDebounce", ms: 30 });
  const levels = ["0", "1", "2", "3", "4", "5"].map((i) => e({ edit: "clickDebounce", values: "1,2,3,4,5,6" }, i));
  expect(levels).toEqual([[3, 10], [5, 10], [10, 15], [10, 20], [15, 25], [15, 40]].map(([press, release]) => ({ kind: "debounce", press, release })));
  for (const k of ["motionSync", "angleSnap", "competitive"]) expect(e({ edit: k }, "", true)).toEqual({ kind: k, on: true });
});
test("X and Y change alone when a stage is split, together otherwise", () => {
  const y = mouse.stages[0].y, x = mouse.stages[0].x;
  expect(editFromControl({ edit: "dpi", stage: "0", split: "1" }, "900", false, mouse)).toEqual({ kind: "dpiStage", stage: 0, x: 900, y });
  expect(editFromControl({ edit: "dpiY", stage: "0", split: "1" }, "900", false, mouse)).toEqual({ kind: "dpiStage", stage: 0, x, y: 900 });
});
test("rapid fire edits keep the other number", () => {
  const m = { ...mouse, bindings: ["left", "fire:20:5", "middle", "back", "forward"] as never };
  expect(editFromControl({ edit: "fireInterval", button: "right" }, "30", false, m)).toEqual({ kind: "button", button: "right", action: "fire:30:5" });
  expect(editFromControl({ edit: "fireCount", button: "right" }, "2", false, m)).toEqual({ kind: "button", button: "right", action: "fire:20:2" });
});
