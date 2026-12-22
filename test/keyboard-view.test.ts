import { readFileSync } from "node:fs";
// @vitest-environment jsdom
import { beforeEach, describe, expect, test } from "vitest";
import { renderKeyboardSection, type KeyboardData, type KeyboardUi } from "../src/ui/keyboard-view.ts";
import { WOOTING_60HE_LAYOUT } from "../src/drivers/wooting/layout.ts";

const ESC = 0x20, A = 0x61, D = 0x63;
function factoryLayer(): number[][] {
  const rows = Array.from({ length: 6 }, () => Array(21).fill(255));
  for (const k of WOOTING_60HE_LAYOUT.flat()) rows[k.matrix >> 5][k.matrix & 31] = k.defaultCode;
  return rows;
}

const data = (over: Partial<KeyboardData> = {}): KeyboardData => ({
  baseActuationMm: 4,
  actuation: { [ESC]: 1, [A]: 0.3 },
  rapid: { [A]: { enabled: true, sensitivityMm: 0.3, continuous: false } },
  baseRapidEnabled: false,
  baseRapidSensitivityMm: 0.3,
  layers: [factoryLayer(), [], [], []],
  layerNote: null,
  akc: [{ kind: "socd", key: A, layer: 0, secondaryKey: D, socdMode: 4, inputBoth: false }],
  rgb: { brightness: 25, effect: "static" },
  profileNames: ["main", null, null, null],
  activeProfile: 0,
  tachyon: false,
  ...over,
});
const ui = (over: Partial<KeyboardUi> = {}): KeyboardUi => ({ tab: "actuation", selection: [], layer: 0, picked: null, akcKind: null, ...over });

const q = (s: string) => document.querySelector(s) as HTMLElement | null;
const qa = (s: string) => [...document.querySelectorAll(s)] as HTMLElement[];
const show = (d: KeyboardData, u: KeyboardUi) => { document.body.innerHTML = renderKeyboardSection(d, u); };
beforeEach(() => { document.body.innerHTML = ""; });

describe("keyboard visual", () => {
  test("draws all 61 keys as buttons addressed by matrix index", () => {
    show(data(), ui());
    const keys = qa(".kb .key");
    expect(keys).toHaveLength(61);
    expect(keys.every((k) => k.tagName === "BUTTON" && k.dataset.matrix)).toBe(true);
    expect(q(`.key[data-matrix="${ESC}"]`)?.textContent).toContain("Esc");
  });
  test("selected keys are marked pressed", () => {
    show(data(), ui({ selection: [ESC] }));
    expect(q(`.key[data-matrix="${ESC}"]`)?.getAttribute("aria-pressed")).toBe("true");
    expect(q(`.key[data-matrix="${A}"]`)?.getAttribute("aria-pressed")).toBe("false");
  });
});

describe("tabs", () => {
  test("has every Wootility section, Gamepad included", () => {
    show(data(), ui());
    expect(qa('[data-action="kb-tab"]').map((t) => t.dataset.tab)).toEqual(
      ["actuation", "rapid", "remap", "advanced", "rgb", "profiles", "gamepad"]);
    expect(q('[data-tab="actuation"]')?.getAttribute("aria-selected")).toBe("true");
  });
});

describe("actuation tab", () => {
  test("each key shows its actuation point, overrides or the default", () => {
    show(data(), ui());
    const badge = (m: number) => q(`.key[data-matrix="${m}"] .badge-v`)?.textContent;
    expect([badge(ESC), badge(A), badge(D)]).toEqual(["1.00", "0.30", "4.00"]);
  });
  test("the slider edits the selected keys, starting from the first one's value", () => {
    show(data(), ui({ selection: [ESC, D] }));
    expect(q(".panel")?.textContent).toMatch(/2 keys/);
    const s = q('input[type="range"][data-edit="keyActuation"]') as HTMLInputElement;
    expect([s.min, s.max, s.step, s.value]).toEqual(["0.1", "4", "0.1", "1"]);
  });
  test("with no keys selected the per-key slider is replaced by a prompt", () => {
    show(data(), ui());
    expect(q('[data-edit="keyActuation"]')).toBeNull();
    expect(q(".panel")?.textContent).toMatch(/select one or more keys/i);
  });
  test("select all, clear and reset are available", () => {
    show(data(), ui({ selection: [ESC] }));
    for (const a of ["select-all", "clear-selection", "reset-actuation"]) expect(q(`[data-action="${a}"]`), a).not.toBeNull();
  });
});

describe("rapid trigger tab", () => {
  test("keys with Rapid Trigger show their sensitivity", () => {
    show(data(), ui({ tab: "rapid" }));
    expect(q(`.key[data-matrix="${A}"] .badge-v`)?.textContent).toBe("0.30");
    expect(q(`.key[data-matrix="${ESC}"] .badge-v`)).toBeNull();
  });
  test("selected keys get enable, sensitivity and continuous controls", () => {
    show(data(), ui({ tab: "rapid", selection: [A] }));
    expect((q('[data-edit="keyRtEnabled"]') as HTMLInputElement).checked).toBe(true);
    expect((q('input[type="range"][data-edit="keyRtSensitivity"]') as HTMLInputElement).value).toBe("0.3");
    expect(q('[data-edit="keyRtContinuous"]')?.getAttribute("type")).toBe("checkbox");
  });
});

describe("remap tab", () => {
  test("offers the main layer and three Fn layers", () => {
    show(data(), ui({ tab: "remap" }));
    expect(qa('[data-action="kb-layer"]').map((b) => b.textContent)).toEqual(["Main layer", "Fn layer 1", "Fn layer 2", "Fn layer 3"]);
  });
  test("keys show what they send on the chosen layer", () => {
    const layers = [factoryLayer(), [], [], []];
    layers[0][1][0] = 50; // Esc sends Tilde
    show(data({ layers }), ui({ tab: "remap" }));
    expect(q(`.key[data-matrix="${ESC}"] .bound`)?.textContent).toBe("` ~");
    expect(q(`.key[data-matrix="${ESC}"]`)?.classList.contains("remapped")).toBe(true);
  });
  test("unchanged main-layer keys show their label once, without a duplicate line", () => {
    show(data(), ui({ tab: "remap" }));
    expect(q(`.key[data-matrix="${A}"] .bound`)).toBeNull();
  });
  test("empty Fn-layer keys stay blank instead of showing a placeholder", () => {
    show(data(), ui({ tab: "remap", layer: 1 }));
    expect(q(`.key[data-matrix="${A}"] .bound`)).toBeNull();
  });
  test("long key names are shortened on the key, with the full name as a tooltip", () => {
    const layers = [factoryLayer(), Array.from({ length: 6 }, () => Array(21).fill(255)), [], []];
    layers[1][3][1] = 193; // Previous Track on A
    show(data({ layers }), ui({ tab: "remap", layer: 1 }));
    const bound = q(`.key[data-matrix="${A}"] .bound`)!;
    expect(bound.textContent).toBe("Prev");
    expect(bound.getAttribute("title")).toBe("Previous Track");
  });
  test("the picked palette key is highlighted", () => {
    show(data(), ui({ tab: "remap", picked: 55 }));
    expect(q('.palette [data-code="55"]')?.getAttribute("aria-pressed")).toBe("true");
    expect(q('.palette [data-code="56"]')?.getAttribute("aria-pressed")).toBe("false");
  });
  test("keys are drop targets and the palette chips are draggable", () => {
    show(data(), ui({ tab: "remap" }));
    expect(q(`.key[data-matrix="${ESC}"]`)?.dataset.drop).toBe("remap");
    const chips = qa('.palette [draggable="true"][data-code]');
    expect(chips.length).toBeGreaterThan(150);
    expect(chips.find((c) => c.dataset.code === "1")?.textContent).toBe("A");
  });
  test("the palette is grouped like Wootility's", () => {
    show(data(), ui({ tab: "remap" }));
    expect(qa(".palette h3").map((h) => h.textContent)).toEqual(
      ["Basic characters", "Extended characters", "Functions", "Profiles", "Media and audio", "Mouse"]);
  });
  test("a disable chip and a restore-defaults button exist", () => {
    show(data(), ui({ tab: "remap" }));
    expect(q('.palette [data-code="255"]')).not.toBeNull();
    expect(q('[data-action="remap-restore-ask"]')).not.toBeNull();
  });
  test("when the layers could not be read, the palette is shown but nothing can be dropped", () => {
    show(data({ layers: null, layerNote: "Could not verify layer 0" }), ui({ tab: "remap" }));
    expect(q(".panel")?.textContent).toContain("Could not verify layer 0");
    expect(q('[data-drop="remap"]')).toBeNull();
  });
});

describe("advanced keys tab", () => {
  test("lists active advanced keys with remove buttons", () => {
    show(data(), ui({ tab: "advanced" }));
    const item = q('[data-akc-item]')!;
    expect(item.textContent).toMatch(/Snappy Tappy/);
    expect(item.textContent).toMatch(/A.*D/);
    expect(item.querySelector('[data-action="akc-remove"]')).not.toBeNull();
  });
  test("keys carry Wootility's short advanced-key codes", () => {
    show(data(), ui({ tab: "advanced" }));
    expect(q(`.key[data-matrix="${A}"] .badge-v`)?.textContent).toBe("SOCD");
    expect(q(`.key[data-matrix="${D}"] .badge-v`)?.textContent).toBe("SOCD");
  });
  test("offers the five Wootility advanced-key types", () => {
    show(data(), ui({ tab: "advanced" }));
    expect(qa('[data-action="akc-kind"]').map((b) => b.dataset.kind)).toEqual(["rappySnappy", "socd", "dks", "modTap", "toggleKey"]);
  });
  test("Snappy Tappy asks for two keys and a priority mode", () => {
    show(data(), ui({ tab: "advanced", akcKind: "socd" }));
    const modes = (qa('[data-akc-field="socdMode"] option') as HTMLOptionElement[]).map((o) => o.textContent);
    expect(modes).toEqual(["Last Input Priority", "Primary Priority", "Secondary Priority", "Neither", "Both"]);
    expect(q('[data-akc-field="inputBoth"]')?.getAttribute("type")).toBe("checkbox");
    expect(q(".panel")?.textContent).toMatch(/select 2 keys/i);
  });
  test("Rappy Snappy asks for two keys and the mode field its payload carries", () => {
    show(data(), ui({ tab: "advanced", akcKind: "rappySnappy" }));
    expect(q('[data-akc-field="socdMode"]')).not.toBeNull();
    expect(q(".panel")?.textContent).toMatch(/select 2 keys/i);
  });
  test("Mod Tap asks for a tap key, a hold key and the just-in-time behaviour", () => {
    show(data(), ui({ tab: "advanced", akcKind: "modTap" }));
    expect(q('select[data-akc-field="tapKey"]')).not.toBeNull();
    expect(q('select[data-akc-field="holdKey"]')).not.toBeNull();
    expect((qa('[data-akc-field="jit"] option') as HTMLOptionElement[]).map((o) => o.textContent))
      .toEqual(["Hold Modifiers", "Never", "Hold Always", "Tap Always"]);
  });
  test("DKS has four bindings, each with a behaviour at the four points", () => {
    show(data(), ui({ tab: "advanced", akcKind: "dks" }));
    expect(qa('select[data-akc-field^="dksKey"]')).toHaveLength(4);
    expect(qa('select[data-akc-field^="dksPoint"]')).toHaveLength(16);
  });
  test("Toggle Key asks for the key to toggle", () => {
    show(data(), ui({ tab: "advanced", akcKind: "toggleKey" }));
    expect(q('select[data-akc-field="keybind"]')).not.toBeNull();
    expect(q('[data-action="akc-save"]')).not.toBeNull();
  });
});

describe("rgb, profiles and gamepad tabs", () => {
  test("RGB has a brightness slider, effect list and a solid colour", () => {
    show(data(), ui({ tab: "rgb" }));
    const b = q('input[type="range"][data-edit="rgbBrightness"]') as HTMLInputElement;
    expect([b.min, b.max, b.value]).toEqual(["0", "100", "25"]);
    expect(qa('[data-edit="rgbEffect"] option').length).toBeGreaterThanOrEqual(15);
    expect(q('input[type="color"][data-edit="rgbColor"]')).not.toBeNull();
  });
  test("profiles shows each slot by name with the active one pressed", () => {
    show(data(), ui({ tab: "profiles" }));
    const chips = qa('[data-action="profile"]');
    expect(chips.map((c) => c.textContent)).toEqual(["main", "Profile 2", "Profile 3", "Profile 4"]);
    expect(chips[0].getAttribute("aria-pressed")).toBe("true");
  });
  test("gamepad explains why it is not available instead of offering unsafe controls", () => {
    show(data(), ui({ tab: "gamepad" }));
    expect(q(".panel")?.textContent).toMatch(/not available yet/i);
    expect(q(".panel [data-edit]")).toBeNull();
  });
});

describe("Tachyon mode", () => {
  test("the Actuation tab has a Tachyon toggle showing the board's state", () => {
    show(data({ tachyon: true }), ui());
    const t = q('input[type="checkbox"][data-edit="tachyon"]') as HTMLInputElement;
    expect(t).not.toBeNull();
    expect(t.checked).toBe(true);
  });
  test("is not offered when the board's state could not be read", () => {
    show(data({ tachyon: null }), ui());
    expect(q('[data-edit="tachyon"]')).toBeNull();
  });
});

describe("Tachyon and the lights", () => {
  const light = () => q('input[type="range"][data-edit="rgbBrightness"]') as HTMLInputElement;
  const rgb = (brightness: number) => ({ brightness, effect: "static", color: null });
  test("brightness stops at 70 % while Tachyon is on, says why, and can be unlocked", () => {
    show(data({ tachyon: true, rgb: rgb(70) }), ui({ tab: "rgb" }));
    expect(light().max).toBe("70");
    expect(q(".panel")?.textContent).toMatch(/limits the light to 70/);
    expect(q('[data-action="light-unlock-ask"]')).not.toBeNull();
    show(data({ tachyon: true, rgb: rgb(70) }), ui({ tab: "rgb", confirmLight: true }));
    expect(q('.ask [data-action="light-unlock"]')).not.toBeNull();
    show(data({ tachyon: true, rgb: rgb(70) }), ui({ tab: "rgb", lightUnlocked: true }));
    expect(light().max).toBe("100");
  });
  test("a light that is already brighter is not cut off on screen", () => {
    show(data({ tachyon: true, rgb: rgb(90) }), ui({ tab: "rgb" }));
    expect([light().max, light().value]).toEqual(["100", "90"]);
  });
  test("without Tachyon there is no limit", () => {
    show(data({ tachyon: false, rgb: rgb(70) }), ui({ tab: "rgb" }));
    expect(light().max).toBe("100");
    expect(q('[data-action="light-unlock-ask"]')).toBeNull();
  });
  test("effects can't be chosen while the keyboard keeps them off", () => {
    show(data({ tachyon: true }), ui({ tab: "rgb" }));
    expect((q('select[data-edit="rgbEffect"]') as HTMLSelectElement).disabled).toBe(true);
    show(data({ tachyon: false }), ui({ tab: "rgb" }));
    expect((q('select[data-edit="rgbEffect"]') as HTMLSelectElement).disabled).toBe(false);
  });
  test("the Tachyon switch says what it does to the lights", () => {
    show(data({ tachyon: false }), ui());
    expect(q(".panel")?.textContent).toMatch(/70 %.*effects/);
  });
  test("lights at 0 % are pointed out, with a button to turn them on", () => {
    show(data({ rgb: rgb(0) }), ui({ tab: "rgb" }));
    expect(q(".panel")?.textContent).toMatch(/lights are off/i);
    expect(q('[data-action="lights-on"]')).not.toBeNull();
    show(data({ rgb: rgb(5) }), ui({ tab: "rgb" }));
    expect(q('[data-action="lights-on"]')).toBeNull();
  });
});

describe("a keyboard that isn't running its saved profile", () => {
  test("says what it runs instead, on every tab, with one button to load the profile", () => {
    for (const tab of ["actuation", "rgb", "profiles"] as const) {
      show(data({ running: { tachyon: false, brightness: 0 } }), ui({ tab }));
      expect(q(".kb-main .ask")?.textContent).toMatch(/Tachyon mode off.*lights at 0 %/);
      expect(qa('[data-action="use-saved"]')).toHaveLength(1);
    }
    show(data({ running: null }), ui());
    expect(q('[data-action="use-saved"]')).toBeNull();
  });
  test("names only what is different, so lights that are off on purpose aren't blamed", () => {
    const says = (running: { tachyon: boolean | null; brightness: number | null }) => { show(data({ running }), ui()); return q(".kb-main > .ask p")!.textContent; };
    expect(says({ tachyon: false, brightness: null })).toBe("Right now it runs with Tachyon mode off.");
    expect(says({ tachyon: null, brightness: 40 })).toBe("Right now it runs with the lights at 40 %.");
    expect(says({ tachyon: null, brightness: null })).toBe("Right now it runs with other actuation or Rapid Trigger settings.");
  });
});

describe("adding and deleting profiles", () => {
  const one = { profileNames: ["main"], activeProfile: 0, canAddProfiles: true };
  test("says how many of the four places are used and offers a new one", () => {
    show(data(one), ui({ tab: "profiles" }));
    expect(q(".panel")?.textContent).toMatch(/1 of 4/);
    expect(q('[data-action="profile-new"]')).not.toBeNull();
    // With a single profile there is nothing to copy to and nothing that may be deleted.
    expect(q(".panel")?.textContent).not.toMatch(/Copy this profile to/);
    expect(q('[data-action="profile-delete-ask"]')).toBeNull();
  });
  test("a new profile asks for a name and what to start from", () => {
    show(data(one), ui({ tab: "profiles", newProfile: true }));
    const name = q("input[data-new-profile]") as HTMLInputElement;
    expect([name.value, name.maxLength]).toEqual(["Profile 2", 30]);
    expect(qa('[data-action="profile-create"]').map((b) => b.dataset.start)).toEqual(["copy", "clean"]);
    expect(q('[data-action="profile-create"][data-start="copy"]')?.textContent).toMatch(/main/);
    expect(q('[data-action="profile-new-cancel"]')).not.toBeNull();
  });
  test("a full keyboard says so instead of offering a fifth", () => {
    show(data({ profileNames: ["a", "b", "c", "d"], activeProfile: 1, canAddProfiles: true }), ui({ tab: "profiles" }));
    expect(q('[data-action="profile-new"]')).toBeNull();
    expect(q(".panel")?.textContent).toMatch(/all 4 places are used/i);
  });
  test("firmware that can't add profiles shows neither button", () => {
    show(data({ profileNames: ["main", null, null, null], activeProfile: 0, canAddProfiles: false }), ui({ tab: "profiles" }));
    expect(qa('[data-action="profile-new"], [data-action="profile-delete-ask"]')).toHaveLength(0);
  });
  test("deleting asks first, by name", () => {
    show(data({ profileNames: ["main", "Ranked"], activeProfile: 1, canAddProfiles: true }), ui({ tab: "profiles" }));
    expect(q('[data-action="profile-delete-ask"]')).not.toBeNull();
    show(data({ profileNames: ["main", "Ranked"], activeProfile: 1, canAddProfiles: true }), ui({ tab: "profiles", confirmDelete: true }));
    expect(q(".ask")?.textContent).toMatch(/Delete "Ranked"/);
    expect(q('[data-action="profile-delete"]')!.dataset.slot).toBe("1");
  });
});

describe("profiles saved in the hub", () => {
  const saved = [{ id: "a", name: "Ranked", savedAt: Date.UTC(2026, 11, 22, 12) }, { id: "b", name: "main", savedAt: Date.UTC(2026, 11, 20, 12) }];
  const one = { profileNames: ["main"], activeProfile: 0, canAddProfiles: true };
  test("the profile is saved with one button, without making a file", () => {
    show(data(one), ui({ tab: "profiles", saved: [] }));
    expect(q('[data-action="profile-save"]')?.textContent).toMatch(/Save this profile/);
    expect(q(".saved-list")).toBeNull();
  });
  test("each saved one can be loaded, added next to the others, made into a file, or deleted", () => {
    show(data(one), ui({ tab: "profiles", saved }));
    expect(qa(".saved-list li b").map((b) => b.textContent)).toEqual(["Ranked", "main"]);
    for (const a of ["saved-load-ask", "saved-add", "saved-file", "saved-delete-ask"]) expect(qa(`[data-action="${a}"]`).map((b) => b.dataset.id), a).toEqual(["a", "b"]);
    show(data({ ...one, profileNames: ["a", "b", "c", "d"] }), ui({ tab: "profiles", saved })); expect(q('[data-action="saved-add"]')).toBeNull(); // no room for a fifth
  });
  test("saving under a name that is taken asks: replace it or keep both", () => {
    show(data(one), ui({ tab: "profiles", saved, confirmSave: "b" }));
    expect(q('.ask [data-action="profile-save-over"]')!.dataset.id).toBe("b"); expect(q('.ask [data-action="profile-save-new"]')).not.toBeNull();
  });
  test("loading replaces what is on the keyboard, and deleting can't be undone, so both ask", () => {
    show(data(one), ui({ tab: "profiles", saved, confirmLoad: "a" }));
    expect(q(".saved-list .ask")?.textContent).toMatch(/Replace everything in "main" with "Ranked"/); expect(q('[data-action="saved-load"]')!.dataset.id).toBe("a");
    show(data(one), ui({ tab: "profiles", saved, confirmForget: "a" })); expect(q('[data-action="saved-delete"]')!.dataset.id).toBe("a");
  });
  test("the keyboard running something else can be put right in both directions", () => {
    show(data({ running: { tachyon: false, brightness: 0 } }), ui());
    expect(qa(".kb-main > .ask [data-action]").map((b) => b.dataset.action)).toEqual(["use-saved", "keep-running"]);
  });
});

describe("remap restore and drag selection hints", () => {
  test("the Remap tab says that right-click puts a key back", () => {
    show(data(), ui({ tab: "remap" }));
    expect(q(".panel")?.textContent).toMatch(/right-click a key/i);
  });
  test("selection tabs say keys can be swept by dragging", () => {
    show(data(), ui({ tab: "rapid" }));
    expect(q(".panel")?.textContent).toMatch(/drag across keys/i);
  });
});

describe("diagnostics", () => {
  test("the keyboard section ends with a diagnostics area with a copy button", () => {
    show(data(), ui());
    expect(q("details.diag [data-action=\"copy-diag\"]")).not.toBeNull();
    expect(q("details.diag textarea[readonly]")).not.toBeNull();
  });
});

describe("advanced keys selection", () => {
  test("the Advanced Keys tab can clear the key selection", () => {
    show(data(), ui({ tab: "advanced", selection: [A, D, ESC] }));
    expect(q('.panel [data-action="clear-selection"]')).not.toBeNull();
  });
});

describe("Rapid Trigger shows what the key really does", () => {
  test("a key without its own setting follows the all-keys default", () => {
    show(data({ rapid: {}, baseRapidEnabled: true, baseRapidSensitivityMm: 0.4 }), ui({ tab: "rapid", selection: [A] }));
    expect((q('[data-edit="keyRtEnabled"]') as HTMLInputElement).checked).toBe(true);
    expect((q('input[type="range"][data-edit="keyRtSensitivity"]') as HTMLInputElement).value).toBe("0.4");
    expect(q(`.key[data-matrix="${A}"] .badge-v`)?.textContent).toBe("0.40");
  });
  test("selected keys with different values say so instead of hiding it", () => {
    show(data({ actuation: { [A]: 1, [D]: 2 } }), ui({ selection: [A, D] }));
    expect(q(".panel")?.textContent).toMatch(/different values/i);
    show(data({ actuation: { [A]: 1, [D]: 1 } }), ui({ selection: [A, D] }));
    expect(q(".panel")?.textContent).not.toMatch(/different values/i);
  });
});

describe("restoring the whole main layer asks first", () => {
  test("one click shows a question, not a write", () => {
    show(data(), ui({ tab: "remap" }));
    expect(q('[data-action="remap-restore"]')).toBeNull();
    expect(q('[data-action="remap-restore-ask"]')).not.toBeNull();
    show(data(), ui({ tab: "remap", confirmRestore: true }));
    expect(q('[data-action="remap-restore"]')).not.toBeNull();
    expect(q('[data-action="remap-restore-cancel"]')).not.toBeNull();
  });
});

describe("RGB panel", () => {
  test("the colour box starts on the keyboard's own colour", () => {
    show(data({ rgb: { brightness: 50, effect: "static", color: "#ff0000" } }), ui({ tab: "rgb" }));
    expect((q('[data-edit="rgbColor"]') as HTMLInputElement).value).toBe("#ff0000");
  });
  test("says effects are off only while Tachyon mode is on", () => {
    show(data({ tachyon: true }), ui({ tab: "rgb" }));
    expect(q(".panel .warn")?.textContent).toMatch(/Tachyon mode is on/);
    show(data({ tachyon: false }), ui({ tab: "rgb" }));
    expect(q(".panel .warn")).toBeNull();
  });
});

describe("selection highlight", () => {
  test("shows only on tabs where selecting keys does something", () => {
    for (const tab of ["actuation", "rapid", "advanced", "rgb"] as const) { show(data(), ui({ tab, selection: [A] })); expect(qa('.key[aria-pressed="true"]')).toHaveLength(1); }
    for (const tab of ["remap", "profiles", "gamepad"] as const) { show(data(), ui({ tab, selection: [A] })); expect(qa('.key[aria-pressed="true"]')).toHaveLength(0); }
  });
});

describe("live keys", () => {
  test("every key can follow its switch and shows its actuation depth as a line", () => {
    show(data(), ui());
    expect(qa(".kb .key[data-live]")).toHaveLength(61);
    expect(q(`.key[data-matrix="${ESC}"]`)!.style.getPropertyValue("--a")).toBe("0.25");
  });
  test("the travel view sits beside the actuation and Rapid Trigger settings", () => {
    for (const tab of ["actuation", "rapid"] as const) { show(data(), ui({ tab })); for (const s of ["[data-live-mm]", "[data-live-name]", "[data-live-state]", "canvas[data-live-trace]", ".switch3d"]) expect(q(s), s).not.toBeNull(); }
    show(data(), ui({ tab: "remap" })); expect(q("[data-live-mm]")).toBeNull();
  });
});

describe("newer settings", () => {
  const presets = () => qa('[data-action="actuation-preset"]').map((b) => b.dataset.mm);
  test("quick selections and actuation presets", () => {
    show(data(), ui({ selection: [A] }));
    expect(qa('[data-action="select-group"]').map((b) => b.dataset.group)).toContain("wasd");
    expect(presets()).toContain("0.1"); expect(presets()).toContain("4");
  });
  test("Rapid Trigger press and release can differ", () => {
    show(data({ rapid: { [A]: { enabled: true, sensitivityMm: 0.3, continuous: false, releaseMm: 0.5 } } }), ui({ tab: "rapid", selection: [A] }));
    expect((q('[data-edit="keyRtSplit"]') as HTMLInputElement).checked).toBe(true);
    expect((q('input[type="range"][data-edit="keyRtRelease"]') as HTMLInputElement).value).toBe("0.5");
    show(data(), ui({ tab: "rapid", selection: [A] }));
    expect(q('[data-edit="keyRtRelease"]')).toBeNull();
  });
  test("each key shows its own color on the RGB tab, and selected keys can be painted", () => {
    const d = data({ colors: { [ESC]: "#ff0000", [A]: "#00ff00" } });
    show(d, ui({ tab: "rgb", selection: [A] }));
    expect(q(`.key[data-matrix="${ESC}"]`)!.style.getPropertyValue("--c")).toBe("#ff0000");
    expect((q('[data-edit="keyColor"]') as HTMLInputElement).value).toBe("#00ff00");
    expect(qa('[data-action="paint"]').length).toBeGreaterThanOrEqual(8);
    show(d, ui({ tab: "rgb" }));
    expect(q('[data-edit="keyColor"]')).toBeNull();
  });
  test("an effect shows exactly the options its firmware format has", () => {
    show(data({ rgb: { brightness: 25, effect: "wave" }, effectLayer: { color: 2, speed: 16, direction: 1 } }), ui({ tab: "rgb" }));
    expect(qa('[data-edit="effectOption"]').map((e) => e.dataset.key).filter((k, i, all) => all.indexOf(k) === i)).toEqual(["color", "speed", "direction"]);
    expect((q('select[data-key="direction"]') as HTMLSelectElement).value).toBe("1");
    show(data({ rgb: { brightness: 25, effect: "static" }, effectLayer: { baseBrightness: 127, useAnalogCurve: false } }), ui({ tab: "rgb" }));
    expect(q('[data-edit="effectOption"]')).toBeNull();
  });
  test("keyboard-wide settings and tick rate appear only when they were read", () => {
    show(data({ tickRate: 1, global: { dimMinutes: 5, offMinutes: 10, debounceFilter: true, invertNumLock: false } }), ui({ tab: "profiles" }));
    expect((q('input[type="range"][data-edit="dimMinutes"]') as HTMLInputElement).value).toBe("5");
    expect((q('[data-edit="debounceFilter"]') as HTMLInputElement).checked).toBe(true);
    show(data({ tickRate: 1 }), ui({ tab: "advanced" }));
    expect((q('select[data-edit="tickRate"]') as HTMLSelectElement).value).toBe("1");
    show(data(), ui({ tab: "profiles" }));
    expect(q('[data-edit="dimMinutes"]')).toBeNull();
  });
  test("a profile can be renamed, backed up and restored", () => {
    show(data(), ui({ tab: "profiles" }));
    expect((q('input[type="text"][data-profile-name]') as HTMLInputElement).value).toBe("main");
    for (const a of ["profile-rename", "profile-export", "profile-import"]) expect(q(`[data-action="${a}"]`), a).not.toBeNull();
    expect(qa('[data-action="profile-copy-ask"]').map((b) => b.dataset.slot)).toEqual(["1", "2", "3"]);
  });
  test("copying over a profile asks first", () => {
    show(data(), ui({ tab: "profiles", confirmCopy: 2 }));
    expect(q('[data-action="profile-copy"]')!.dataset.slot).toBe("2");
    expect(q(".panel")!.textContent).toMatch(/replace/i);
  });
});

test("the spring closes its gaps when pushed, and its wire keeps its thickness", () => {
  show(data(), ui());
  expect(qa(".sw-spring path").map((p) => p.getAttribute("class"))).toEqual(["behind", "gap", "wire"]);
  const css = readFileSync("src/styles.css", "utf8");
  expect(css).toMatch(/\.sw-spring path \{ vector-effect: non-scaling-stroke; \}/);
  // Five turns of 2.9 px wire still fit between the seat and the magnet with the key all the way down.
  const squeezed = 98 * (1 - Number(/scaleY\(calc\(1 - var\(--d\) \* (\.\d+)\)\)/.exec(css)![1]));
  expect(squeezed).toBeGreaterThan(5 * 2.9); expect(squeezed).toBeLessThan(20);
});
