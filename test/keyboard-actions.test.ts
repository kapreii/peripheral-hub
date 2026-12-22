import { describe, expect, test } from "vitest";
import { akcRequest, dragSelection, hexToRgb565, pointsBetween, rapidEdit, rgb565ToHex, restoreCode, toggleSelection } from "../src/ui/keyboard-actions.ts";

const A = 0x61, D = 0x63, ESC = 0x20;

describe("toggleSelection", () => {
  test("adds and removes a key, keeping click order", () => {
    expect(toggleSelection([A], D)).toEqual([A, D]);
    expect(toggleSelection([A, D], A)).toEqual([D]);
  });
});

describe("akcRequest", () => {
  test("Snappy Tappy: first key is primary, second is the secondary key", () => {
    expect(akcRequest("socd", { socdMode: "4", inputBoth: false }, [A, D])).toEqual({
      ok: true, keyIndex: A, payload: { kind: "socd", secondaryKey: D, socdMode: 4, inputBothOnBottomOut: false },
    });
  });
  test("Snappy Tappy with one key is refused", () => {
    expect(akcRequest("socd", { socdMode: "4" }, [A])).toEqual({ ok: false, error: "Select exactly 2 keys." });
  });
  test("Rappy Snappy", () => {
    expect(akcRequest("rappySnappy", { socdMode: "0" }, [A, D])).toEqual({
      ok: true, keyIndex: A, payload: { kind: "rappySnappy", secondaryKey: D, socdMode: 0 },
    });
  });
  test("Mod Tap leaves hold duration unset so the firmware default applies", () => {
    expect(akcRequest("modTap", { tapKey: "38", holdKey: "99", jit: "0" }, [ESC])).toEqual({
      ok: true, keyIndex: ESC, payload: { kind: "modTap", tapKey: 38, holdKey: 99, jitActivation: 0 },
    });
  });
  test("Toggle Key", () => {
    expect(akcRequest("toggleKey", { keybind: "119" }, [ESC])).toEqual({
      ok: true, keyIndex: ESC, payload: { kind: "toggleKey", keybind: 119 },
    });
  });
  test("single-key types refuse two keys", () => {
    expect(akcRequest("toggleKey", { keybind: "119" }, [A, D])).toEqual({ ok: false, error: "Select exactly 1 key." });
  });
  test("DKS packs four bindings and their point behaviours", () => {
    const fields: Record<string, string> = { dksKey0: "1", dksKey1: "255", dksKey2: "255", dksKey3: "255" };
    for (let b = 0; b < 4; b++) for (let p = 0; p < 4; p++) fields[`dksPoint${b}_${p}`] = b === 0 ? String([1, 0, 0, 2][p]) : "0";
    const r = akcRequest("dks", fields, [ESC]);
    expect(r.ok).toBe(true);
    if (r.ok && r.payload.kind === "dks") {
      expect([...r.payload.keys]).toEqual([1, 255, 255, 255]);
      expect([...r.payload.bitmappedActions]).toEqual([1, 0, 0, 2]);
      expect(r.payload.secondaryActuationRaw).toBeUndefined();
    }
  });
  test("a DKS binding that never does anything is refused, with the binding named", () => {
    const fields: Record<string, string> = { dksKey0: "1", dksKey1: "2", dksKey2: "255", dksKey3: "255", dksPoint0_0: "1" };
    expect(akcRequest("dks", fields, [ESC])).toEqual({ ok: false, error: "Binding 2 has a key but no action at any point of the press." });
  });
  test("DKS with no binding is refused", () => {
    const fields: Record<string, string> = { dksKey0: "255", dksKey1: "255", dksKey2: "255", dksKey3: "255" };
    expect(akcRequest("dks", fields, [ESC])).toEqual({ ok: false, error: "Choose at least one DKS binding." });
  });
});

describe("hexToRgb565", () => {
  test("converts a colour picker value to the keyboard's RGB565", () => {
    expect([hexToRgb565("#ffffff"), hexToRgb565("#ff0000"), hexToRgb565("#00ff00"), hexToRgb565("#0000ff")])
      .toEqual([0xffff, 0xf800, 0x07e0, 0x001f]);
  });
});

describe("rapidEdit", () => {
  const form = { on: false, mm: 0.3, continuous: false };
  test("the switch turns Rapid Trigger on and off", () => {
    expect(rapidEdit("keyRtEnabled", { ...form, on: true })).toEqual({ sensitivityMm: 0.3, continuous: false });
    expect(rapidEdit("keyRtEnabled", form)).toEqual({ enabled: false });
  });
  test("moving the sensitivity slider turns it on, so the slider never snaps back", () => {
    expect(rapidEdit("keyRtSensitivity", { ...form, mm: 0.7 })).toEqual({ sensitivityMm: 0.7, continuous: false });
  });
  test("so does turning continuous mode on; turning it off while Rapid Trigger is off changes nothing", () => {
    expect(rapidEdit("keyRtContinuous", { ...form, continuous: true })).toEqual({ sensitivityMm: 0.3, continuous: true });
    expect(rapidEdit("keyRtContinuous", form)).toEqual({ enabled: false });
  });
});

describe("pointsBetween (fast drags)", () => {
  test("fills the gap between two pointer positions so no key is jumped over", () => {
    const pts = pointsBetween([0, 0], [100, 0], 20);
    expect(pts.at(-1)).toEqual([100, 0]);
    for (let i = 1; i < pts.length; i++) expect(pts[i][0] - pts[i - 1][0]).toBeLessThanOrEqual(20);
    expect(pts[0][0]).toBeLessThanOrEqual(20);
  });
  test("a still pointer is one point", () => expect(pointsBetween([5, 5], [5, 5], 20)).toEqual([[5, 5]]));
});

describe("rgb565ToHex", () => {
  test("turns the keyboard's colour back into one the colour box can show", () =>
    expect([0xffff, 0xf800, 0x07e0, 0x001f, 0].map(rgb565ToHex)).toEqual(["#ffffff", "#ff0000", "#00ff00", "#0000ff", "#000000"]));
});

describe("restoreCode (right-click in Remap)", () => {
  test("main layer: the key's factory key", () => {
    expect(restoreCode(0, A)).toBe(1); // A
    expect(restoreCode(0, ESC)).toBe(38); // Escape
  });
  test("Fn layers: no key, so the main layer key shows through", () => {
    expect(restoreCode(2, A)).toBe(255);
  });
  test("an unknown matrix position has nothing to restore", () => {
    expect(restoreCode(0, 0x1f)).toBeNull();
  });
});

describe("dragSelection", () => {
  test("starting on an unselected key adds every key swept over", () => {
    expect(dragSelection([ESC], A, [A, D])).toEqual([ESC, A, D]);
  });
  test("starting on a selected key removes every key swept over", () => {
    expect(dragSelection([ESC, A, D], A, [A, D])).toEqual([ESC]);
  });
  test("never duplicates a key", () => {
    expect(dragSelection([A], D, [D, A, D])).toEqual([A, D]);
  });
});

import { QUICK_SELECTIONS } from "../src/ui/keyboard-actions.ts";
describe("newer key options", () => {
  test("Mod Tap hold time is stored in 10 ms steps", () => {
    const r = akcRequest("modTap", { tapKey: "1", holdKey: "2", jit: "0", holdMs: "250" }, [5]);
    expect(r).toMatchObject({ ok: true, payload: { holdDurationRaw: 25 } });
    expect(akcRequest("modTap", { tapKey: "1", holdKey: "2", holdMs: "5" }, [5])).toMatchObject({ ok: false });
  });
  test("DKS carries its bottom-out depth", () => {
    const r = akcRequest("dks", { dksKey0: "4", dksPoint0_0: "2", dksKey1: "255", dksKey2: "255", dksKey3: "255", dksDepth: "3.5" }, [5]);
    expect(r).toMatchObject({ ok: true, payload: { secondaryActuationRaw: 16384 + 3.5 * 4096 } });
  });
  test("Rapid Trigger can use another sensitivity for letting go", () => {
    expect(rapidEdit("keyRtRelease", { on: true, mm: 0.3, continuous: false, split: true, releaseMm: 0.5 })).toEqual({ sensitivityMm: 0.3, continuous: false, secondarySensitivityMm: 0.5 });
    expect(rapidEdit("keyRtSplit", { on: true, mm: 0.3, continuous: false, split: false, releaseMm: 0.5 })).toEqual({ sensitivityMm: 0.3, continuous: false });
    expect(rapidEdit("keyRtSplit", { on: false, mm: 0.3, continuous: true, split: true, releaseMm: 0.5 })).toMatchObject({ secondarySensitivityMm: 0.5 });
  });
  test("quick selections name real keys", () => {
    expect(QUICK_SELECTIONS.find((g) => g.id === "wasd")!.keys).toEqual([0x42, 0x61, 0x62, 0x63]);
    expect(QUICK_SELECTIONS.find((g) => g.id === "letters")!.keys).toHaveLength(26);
  });
});
