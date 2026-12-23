import { readFileSync } from "node:fs";
// @vitest-environment jsdom
import { DEFAULT_LOOK } from "../src/ui/look.ts";
import { beforeEach, describe, expect, test } from "vitest";
import { patchBattery, render, type HubModel } from "../src/ui/view.ts";
import { THEMES } from "../src/ui/themes.ts";
import type { LycanSnapshot } from "../src/drivers/lycan/client.ts";

const lycan: LycanSnapshot = {
  pollingHz: 2000, sleepSeconds: 90, angle: 0, sensorPos: 0,
  spdt: { left: false, right: false }, longRange: false, lodMm: 1.2,
  stageCount: 2, activeStage: 0, stages: [{ x: 3200, y: 3200 }, { x: 800, y: 800 }],
  bindings: ["left", "right", "middle", "back", "forward"],
  debounce: { press: 5, release: 10 }, wheelDebounce: 15, motionSync: true, angleSnap: false, competitive: false,
};

const base: HubModel = {
  webhid: true,
  view: "home",
  keyboard: null,
  mouse: null,
};

const kbData = {
  baseActuationMm: 1.5, actuation: {}, rapid: {}, baseRapidEnabled: true, baseRapidSensitivityMm: 0.3,
  layers: null, layerNote: null, akc: [], rgb: null, tachyon: false, profileNames: ["main", null, null, null], activeProfile: 0,
};
const kb = (over: Partial<NonNullable<HubModel["keyboard"]>> = {}): HubModel["keyboard"] => ({
  name: "Wooting 60HE+", configurable: true, error: null, latestFirmware: { firmware: "2.14.0", wootility: "5.4.0", url: "https://wooting.io/wootility/changelogs/5.4.0" },
  status: { firmwareVersion: "2.13.0", activeProfile: 0, profileCount: 4, profileNames: ["main", null, null, null], actuationMm: 1.5, rapidTriggerEnabled: true, rapidTriggerSensitivityMm: 0.3 },
  data: kbData,
  ui: { tab: "actuation", selection: [], layer: 0, picked: null, akcKind: null },
  ...over,
});
const kbTab = (tab: string) => kb({ ui: { tab: tab as never, selection: [], layer: 0, picked: null, akcKind: null } });
const ms = (over: Partial<NonNullable<HubModel["mouse"]>> = {}): HubModel["mouse"] => ({
  name: "G-Wolves Lycan", configurable: true, error: null, state: lycan, battery: { percent: 87, charging: false }, ...over,
});

function show(model: HubModel) {
  document.body.innerHTML = render(model);
  return document.body;
}
const q = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const qa = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
/** A setting shown as a slider plus an exact-number box that share data-pair. */
function pair(edit: string, extra = "") {
  const range = q(`input[type="range"][data-edit="${edit}"]${extra}`) as HTMLInputElement | null;
  const number = q(`input[type="number"][data-edit="${edit}"]${extra}`) as HTMLInputElement | null;
  expect(range, `${edit} slider`).not.toBeNull();
  expect(number, `${edit} number box`).not.toBeNull();
  expect(range!.dataset.pair).toBe(number!.dataset.pair);
  return { range: range!, number: number! };
}
const attrs = (e: HTMLInputElement) => [e.min, e.max, e.step, e.value];

beforeEach(() => { document.body.innerHTML = ""; });

describe("home", () => {
  test("without device access it says what to do", () => {
    show({ ...base, webhid: false });
    expect(document.body.textContent).toMatch(/can't reach USB devices.*Peripheral Hub\.exe/);
  });
  test("while it is still looking it says so instead of 'Not detected'", () => {
    show({ ...base, scanning: true });
    expect(document.body.textContent).not.toMatch(/Not detected/);
    expect(qa(".tile").map((t) => t.textContent)).toEqual([expect.stringMatching(/Looking/), expect.stringMatching(/Looking/)]);
  });
  test("a device being read says so on its tile and its screen", () => {
    show({ ...base, mouse: ms({ configurable: false, loading: true, state: null, battery: null }) });
    expect(q('[data-tile="mouse"]')?.textContent).toMatch(/Reading/);
    // The room kept for the facts is not a fact: hidden from screen readers, and nothing takes it for a battery level.
    expect(q('[data-tile="mouse"] .facts')?.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(q('[data-tile="mouse"] .fact, [data-tile="mouse"] [data-battery]')).toBeNull();
    show({ ...base, view: "mouse", mouse: ms({ configurable: false, loading: true, state: null, battery: null }) });
    expect(document.body.textContent).toMatch(/Reading/);
    expect(q(".warn")).toBeNull();
  });
  test("a device problem is visible on the home tile", () => {
    show({ ...base, mouse: ms({ configurable: false, state: null, battery: null, error: "It may be asleep." }) });
    expect(q('[data-tile="mouse"]')?.textContent).toMatch(/asleep/);
  });

  test("with nothing plugged in there is a rescan button and two empty tiles", () => {
    show(base);
    expect(q('[data-action="rescan"]')).not.toBeNull();
    expect(q('[data-action="grant"]')).toBeNull();
    expect(document.body.textContent).toMatch(/detects them automatically/);
    expect(qa(".tile")).toHaveLength(2);
    expect(q('[data-tile="keyboard"]')?.textContent).toMatch(/Not detected/);
  });

  test("detected devices are shown by name", () => {
    show({ ...base, keyboard: kb(), mouse: ms() });
    expect(q('[data-tile="keyboard"]')!.textContent).toContain("Wooting 60HE+"); expect(q('[data-tile="mouse"]')!.textContent).toContain("G-Wolves Lycan");
  });

  test("the keyboard tile flags a firmware update", () => {
    show({ ...base, keyboard: kb() });
    expect(q('[data-tile="keyboard"]')?.textContent).toMatch(/Firmware update available/);
  });

  test("device names are escaped", () => {
    show({ ...base, keyboard: kb({ name: "<img src=x onerror=alert(1)>" }) });
    expect(q("img")).toBeNull();
    expect(q('[data-tile="keyboard"]')!.textContent).toContain("<img src=x");
  });
});

describe("battery meter", () => {
  test("the mouse tile shows the battery under the drawing", () => {
    show({ ...base, mouse: ms() });
    const meter = q('[data-tile="mouse"] [data-battery]')!;
    expect(meter.textContent).toContain("87%");
    expect(meter.getAttribute("data-level")).toBe("high");
    expect((meter.querySelector("meter") as HTMLMeterElement).value).toBe(87);
  });
  test("the mouse section shows it too", () => {
    show({ ...base, view: "mouse", mouse: ms({ battery: { percent: 15, charging: false } }) });
    const meter = q('[data-battery]')!;
    expect(meter.textContent).toContain("15%");
    expect(meter.getAttribute("data-level")).toBe("low");
  });
  test("charging shows a charging label and caps at 99% like mouse.xyz", () => {
    show({ ...base, mouse: ms({ battery: { percent: 100, charging: true } }) });
    const meter = q('[data-battery]')!;
    expect(meter.textContent).toContain("99%");
    expect(meter.textContent).toMatch(/charging/);
  });
  test("on the cable it is green with a bolt and says so, however empty it is", () => {
    for (const percent of [4, 35, 80]) {
      show({ ...base, mouse: ms({ battery: { percent, charging: true } }) });
      const b = q("[data-battery]")!;
      expect(b.hasAttribute("data-charging"), `${percent}`).toBe(true); expect(b.querySelector(".cell .bolt")).not.toBeNull();
      expect(b.querySelector(".battery-text")!.textContent).toBe(`${percent}%, charging`);
    }
    show({ ...base, mouse: ms({ battery: { percent: 4, charging: false } }) }); expect(q("[data-charging], .bolt")).toBeNull();
    // The rule for charging comes after the ones for a low battery, so it wins.
    const css = readFileSync("src/styles.css", "utf8"); expect(css.indexOf(".battery[data-charging] .cell i")).toBeGreaterThan(css.indexOf('.battery[data-level="low"] .cell i'));
  });
  test("an unknown battery shows no meter", () => {
    show({ ...base, mouse: ms({ battery: null }) });
    expect(q('[data-battery]')).toBeNull();
  });
});

describe("keyboard section", () => {
  test("shows installed vs latest firmware with an update notice", () => {
    show({ ...base, view: "keyboard", keyboard: kb() });
    const fw = q('[data-section="firmware"]')!.textContent!;
    expect(fw).toContain("2.13.0");
    expect(fw).toContain("2.14.0");
    expect(fw).toMatch(/Update available/);
  });

  test("actuation is a 0.1-4.0 mm slider with an exact-number box", () => {
    show({ ...base, view: "keyboard", keyboard: kb() });
    const { range, number } = pair("actuation");
    expect(attrs(range)).toEqual(["0.1", "4", "0.1", "1.5"]);
    expect(attrs(number)).toEqual(["0.1", "4", "0.1", "1.5"]);
  });

  test("the Rapid Trigger tab keeps the every-key default as a slider", () => {
    show({ ...base, view: "keyboard", keyboard: kbTab("rapid") });
    expect(attrs(pair("rtSensitivity").range)).toEqual(["0.1", "4", "0.1", "0.3"]);
    expect((q('[data-edit="rtEnabled"]') as HTMLInputElement).checked).toBe(true);
  });

  test("the Profiles tab reflects the board", () => {
    show({ ...base, view: "keyboard", keyboard: kbTab("profiles") });
    const profiles = qa('[data-action="profile"]');
    expect(profiles.map((b) => b.dataset.slot)).toEqual(["0", "1", "2", "3"]);
    expect(profiles.map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false", "false", "false"]);
  });

  test("the keyboard section includes the keyboard visual and all tabs", () => {
    show({ ...base, view: "keyboard", keyboard: kb() });
    expect(qa(".kb .key")).toHaveLength(61);
    expect(qa('[data-action="kb-tab"]')).toHaveLength(7);
  });

  test("a recognised board without a driver shows no controls", () => {
    show({ ...base, view: "keyboard", keyboard: kb({ name: "Wooting 60HE (AVR)", configurable: false, status: null }) });
    expect(q("[data-edit]")).toBeNull();
    expect(document.body.textContent).toMatch(/can't change this board's settings yet/);
  });
});

describe("mouse section", () => {
  beforeEach(() => show({ ...base, view: "mouse", mouse: ms() }));

  test("polling is a 7-stop slider positioned on the current rate", () => {
    const s = q('input[type="range"][data-edit="polling"]') as HTMLInputElement;
    expect(s.dataset.values).toBe("125,250,500,1000,2000,4000,8000");
    expect(attrs(s)).toEqual(["0", "6", "1", "4"]);
    expect(q(`[data-label="${s.dataset.pair}"]`)?.textContent).toBe("2000 Hz");
  });

  test("sleep, angle and center position are sliders with the mouse's ranges", () => {
    expect(attrs(pair("sleep").range)).toEqual(["30", "600", "10", "90"]);
    expect(attrs(pair("angle").range)).toEqual(["-30", "30", "1", "0"]);
    expect(attrs(pair("sensorPos").range)).toEqual(["-100", "101", "1", "0"]);
  });

  test("SPDT and long distance are toggles", () => {
    expect(q('[data-edit="spdtLeft"]')?.getAttribute("type")).toBe("checkbox");
    expect(q('[data-edit="spdtRight"]')?.getAttribute("type")).toBe("checkbox");
    expect(q('[data-edit="longRange"]')?.getAttribute("type")).toBe("checkbox");
  });

  test("lift-off is a 5-stop slider on the current level", () => {
    const s = q('input[type="range"][data-edit="lod"]') as HTMLInputElement;
    expect(s.dataset.values).toBe("0.7,0.9,1.2,1.4,1.6");
    expect(attrs(s)).toEqual(["0", "4", "1", "2"]);
    expect(q(`[data-label="${s.dataset.pair}"]`)?.textContent).toBe("1.2 mm");
  });

  test("each DPI stage has a slider, an exact box up to 40000, and one-click presets", () => {
    const first = pair("dpi", '[data-stage="0"]');
    expect(first.number.value).toBe("3200");
    expect(first.number.max).toBe("40000");
    expect(attrs(first.range)).toEqual(["0", "1000", "1", "622"]); // proportional scale, see scale.ts
    expect(first.range.getAttribute("aria-valuetext")).toBe("3200 DPI");
    expect(pair("dpi", '[data-stage="1"]').number.value).toBe("800");
    const chips = qa('[data-action="dpi-preset"][data-stage="0"]').map((b) => b.dataset.value);
    expect(chips).toEqual(["400", "800", "1600", "3200", "6400", "10000", "20000", "40000"]);
  });

  test("the only Left Click button cannot be switched to anything else in the UI", () => {
    const left = q('[data-edit="button"][data-button="left"]') as HTMLSelectElement;
    const enabled = [...left.options].filter((o) => !o.disabled).map((o) => o.value);
    expect(enabled).toEqual(["left"]);
  });

  test("other buttons can pick any action, grouped, with media, scroll, rapid fire and shortcuts", () => {
    const fwd = q('[data-edit="button"][data-button="forward"]') as HTMLSelectElement;
    expect([...fwd.querySelectorAll("optgroup")].map((g) => g.label)).toEqual(["Mouse", "DPI and polling", "Scroll", "Media and apps", "Special"]);
    const values = [...fwd.options].map((o) => o.value);
    for (const v of ["scrollUp", "pollingCycle", "media:205", "fire:10:3", "shortcut"]) expect(values).toContain(v);
    expect([...fwd.options].every((o) => !o.disabled)).toBe(true);
  });

  test("an unsupported G-Wolves mouse shows no controls", () => {
    show({ ...base, view: "mouse", mouse: ms({ name: "G-Wolves 8K receiver", configurable: false, state: null }) });
    expect(q("[data-edit]")).toBeNull();
    expect(document.body.textContent).toMatch(/can't change this mouse's settings yet/);
  });
});

describe("more mouse settings", () => {
  const mouse = (over: Partial<LycanSnapshot>, ui = {}) => show({ ...base, view: "mouse", mouse: ms({ state: { ...lycan, ...over } }), mouseUi: { split: [], capturing: null, ...ui } });
  const level = () => q('input[type="range"][data-edit="clickDebounce"]') as HTMLInputElement | null;
  const diy = () => q('input[type="checkbox"][data-edit="diy"]') as HTMLInputElement;
  test("one click debounce with G-Wolves' six levels", () => {
    mouse({}); // 5 / 10 ms
    expect(level()!.dataset.values).toBe("1,2,3,4,5,6"); expect(level()!.value).toBe("1"); expect(q(".hue-amber output")!.textContent).toBe("2");
    expect(diy().checked).toBe(false); expect(q('[data-edit="debouncePress"], [data-edit="debounceRelease"]')).toBeNull();
  });
  test("DIY swaps the levels for exact press and release times, like on mouse.xyz", () => {
    mouse({}, { diy: true }); expect(diy().checked).toBe(true); expect(level()).toBeNull();
    expect(attrs(pair("debouncePress").range)).toEqual(["0", "30", "1", "5"]); expect(attrs(pair("debounceRelease").range)).toEqual(["0", "40", "1", "10"]);
  });
  test("times that fit no level show as DIY by themselves", () => {
    mouse({ debounce: { press: 7, release: 33 } }); expect(diy().checked).toBe(true); expect(pair("debouncePress").number.value).toBe("7");
    mouse({ debounce: { press: 7, release: 33 } }, { diy: false }); expect(level()).not.toBeNull(); expect(q(".hue-amber output")!.textContent).toBe("custom");
  });
  test("what mouse.xyz hides behind its arrow is under More settings", () => {
    mouse({}); const more = q("details.more")!; expect(more.querySelector("summary")!.textContent).toBe("More settings");
    for (const e of ["motionSync", "angleSnap", "wheelDebounce"]) { expect(more.querySelector(`[data-edit="${e}"]`), e).not.toBeNull(); expect(qa(`[data-edit="${e}"]`).every((x) => more.contains(x))).toBe(true); }
  });
  test("Axis Sync is on while X and Y are the same, and is what sets them apart", () => {
    const axis = () => q('[data-stage="0"][data-axis]')!;
    mouse({}); expect(axis().textContent).toBe("Axis Sync"); expect([axis().getAttribute("aria-pressed"), axis().dataset.action]).toEqual(["true", "dpi-split"]);
    mouse({}, { split: [0] }); expect([axis().getAttribute("aria-pressed"), axis().dataset.action]).toEqual(["false", "dpi-split"]);
    mouse({ stages: [{ x: 800, y: 400 }, { x: 800, y: 800 }] }); expect([axis().getAttribute("aria-pressed"), axis().dataset.action]).toEqual(["false", "dpi-join"]);
  });
  test("reports are only tracked after pressing the button, which then stops it again", () => {
    mouse({}); expect(q("[data-rate], [data-rate-max]")).toBeNull();
    expect(q('[data-action="track"]')!.textContent).toBe("Track reports"); expect(q("[data-clicks]")).not.toBeNull();
    mouse({}, { tracking: true }); expect(q("[data-rate]")).not.toBeNull(); expect(q("[data-rate-max]")).not.toBeNull();
    expect(q('[data-action="track"]')!.textContent).toBe("Stop tracking");
  });
  test("sensor switches", () => {
    mouse({});
    expect((q('[data-edit="motionSync"]') as HTMLInputElement).checked).toBe(true);
    for (const e of ["angleSnap", "competitive"]) expect((q(`[data-edit="${e}"]`) as HTMLInputElement).checked).toBe(false);
  });
  test("stages can be added up to 7 and removed down to 1", () => {
    mouse({});
    expect(q('[data-action="stage-add"]')).not.toBeNull();
    expect(q('[data-action="stage-remove"]')).not.toBeNull();
    mouse({ stageCount: 1, stages: [{ x: 800, y: 800 }] });
    expect(q('[data-action="stage-remove"]')).toBeNull();
    mouse({ stageCount: 7, stages: Array(7).fill({ x: 800, y: 800 }) });
    expect(q('[data-action="stage-add"]')).toBeNull();
  });
  test("a stage with different X and Y shows both; the others can be split", () => {
    mouse({ stages: [{ x: 800, y: 1600 }, { x: 400, y: 400 }] });
    expect(pair("dpiY", '[data-stage="0"]').number.value).toBe("1600");
    expect(q('[data-edit="dpiY"][data-stage="1"]')).toBeNull();
    mouse({}, { split: [1] });
    expect(q('[data-edit="dpiY"][data-stage="1"]')).not.toBeNull();
  });
  test("rapid fire shows its two numbers, a shortcut shows its keys, anything unknown is kept and named", () => {
    mouse({ bindings: ["left", "fire:20:5", "key:1:6", "other:9:1", "media:226"] });
    expect(attrs(pair("fireInterval", '[data-button="right"]').range)).toEqual(["10", "255", "1", "20"]);
    expect(pair("fireCount", '[data-button="right"]').number.value).toBe("5");
    const chosen = (b: string) => { const s = q(`[data-edit="button"][data-button="${b}"]`) as HTMLSelectElement; return s.options[s.selectedIndex].textContent; };
    expect(chosen("middle")).toBe("Shortcut: Ctrl + C");
    expect(chosen("back")).toMatch(/set in mouse\.xyz/i);
    expect(chosen("forward")).toBe("Mute");
  });
  test("while capturing a shortcut the row asks for the keys and offers a way out", () => {
    mouse({}, { capturing: "back" });
    expect(q('[data-button-row="back"]')?.textContent).toMatch(/press the keys/i);
    expect(q('[data-action="capture-cancel"]')).not.toBeNull();
  });
  test("the picture and the live panel are there to test clicks, wheel and report rate", () => {
    mouse({});
    for (const c of ["left", "right", "middle", "back", "forward"]) expect(q(`.mouse3d [data-part="${c}"]`), c).not.toBeNull();
    expect(q("[data-clicks]")).not.toBeNull();
  });
});

describe("other brands on the home screen", () => {
  const other = { id: "1532:00b7", vendorId: 0x1532, productId: 0xb7, kind: "mouse" as const, brand: "Razer", name: "DeathAdder <V3>" };
  const deskOf = (slot: string) => q(`[data-tile="${slot}"]`)!;
  test("a mouse or keyboard of any brand lies on the desk like the rest", () => {
    const board = { ...other, id: "3434:0b10", kind: "keyboard" as const, brand: "Keychron", name: "Q1 HE" };
    show({ ...base, others: [other, board] });
    expect(deskOf("mouse").querySelector<HTMLElement>('button[data-action="open-other"]')!.dataset.id).toBe("1532:00b7"); expect(deskOf("mouse").textContent).toContain("Razer DeathAdder <V3>");
    expect(deskOf("keyboard").querySelector<HTMLElement>('button[data-action="open-other"]')!.dataset.id).toBe("3434:0b10");
    expect(q(".others")).toBeNull(); expect(document.body.textContent).not.toMatch(/Not detected/);
  });
  test("further ones are listed below", () => {
    const second = { ...other, id: "1:2", brand: "Hitscan", name: "Hyperlight" };
    show({ ...base, mouse: ms(), others: [other, second] });
    expect(deskOf("mouse").textContent).toContain("Lycan"); expect(qa(".others [data-action=\"open-other\"]").map((b) => b.dataset.id)).toEqual(["1532:00b7", "1:2"]);
    show({ ...base, others: [other, second] }); expect(qa(".others [data-action=\"open-other\"]").map((b) => b.dataset.id)).toEqual(["1:2"]);
  });
  test("its settings come in groups, and the last left click is locked", () => {
    show({ ...base, view: "other", others: [other], other: { device: other, loading: false, error: null, note: null, facts: [], controls: [
      { id: "polling", kind: "steps", label: "Polling rate", value: 1000, values: [500, 1000], unit: " Hz" },
      { id: "button:Left", group: "Buttons", kind: "choice", label: "Left", value: "Left Click", options: [["Left Click", "Left Click"], ["Back", "Back"]], locked: true },
      { id: "light:0:color", group: "Lighting", kind: "color", label: "Color", value: "#ff0000" }] } });
    expect(qa("[data-group] h2").map((h) => h.textContent)).toEqual(["Settings", "Buttons", "Lighting"]);
    expect((q('select[data-id="button:Left"]') as HTMLSelectElement).disabled).toBe(true); expect(q('[data-group="Buttons"]')!.textContent).toMatch(/only left click/i);
    expect((q('input[type="color"][data-id="light:0:color"]') as HTMLInputElement).value).toBe("#ff0000");
  });
  test("a device with a community driver shows its settings", () => {
    show({ ...base, view: "other", others: [other], other: { device: other, loading: false, error: null, note: null, facts: ["Battery 80%"], controls: [
      { id: "polling", kind: "steps", label: "Polling rate", value: 1000, values: [125, 500, 1000], unit: " Hz" },
      { id: "dpi", kind: "slider", label: "DPI", value: 800, min: 100, max: 20000, step: 50, unit: "DPI" },
      { id: "motionSync", kind: "toggle", label: "Motion Sync", value: true },
      { id: "effect", kind: "choice", label: "Effect", value: "b", options: [["a", "Off"], ["b", "Wave"]] },
    ] } });
    expect(attrs(pair("generic", '[data-id="dpi"]').range)).toEqual(["100", "20000", "50", "800"]);
    expect((q('[data-edit="generic"][data-id="motionSync"]') as HTMLInputElement).checked).toBe(true);
    expect((q('select[data-edit="generic"][data-id="effect"]') as HTMLSelectElement).value).toBe("b");
    expect((q('[data-edit="generic"][data-id="polling"]') as HTMLInputElement).dataset.values).toBe("125,500,1000");
    expect(document.body.textContent).toContain("Battery 80%");
  });
  test("one without a driver says so and still offers the tester", () => {
    show({ ...base, view: "other", others: [other], other: { device: other, loading: false, error: null, note: null, facts: [], controls: null } });
    expect(document.body.textContent).toMatch(/can't change/i);
    expect(q('[data-action="track"]')).not.toBeNull();
    show({ ...base, view: "other", others: [], other: { device: { ...other, kind: "keyboard" }, loading: false, error: null, note: null, facts: [], controls: null } });
    expect(qa(".tester [data-code]").length).toBeGreaterThan(100);
  });
});

describe("opening a device", () => {
  test("the whole card is one button, named after the device, that lies over its picture and its text", () => {
    show({ ...base, keyboard: kb(), mouse: ms() });
    for (const slot of ["keyboard", "mouse"]) {
      const open = qa(`[data-tile="${slot}"] [data-action="open-${slot}"]`); expect(open, slot).toHaveLength(1);
      expect(open[0].tagName).toBe("BUTTON"); expect(open[0].parentElement).toBe(q(`[data-tile="${slot}"]`)); // as large as the card, not as its picture
      expect(open[0].children).toHaveLength(0);
      expect(qa(`[data-tile="${slot}"] button`)).toHaveLength(1);
    }
    expect(q('.tile [data-action="open-mouse"]')!.getAttribute("aria-label")).toBe("Open G-Wolves Lycan");
  });
  test("with nothing plugged in there is nothing to press, and no glow", () => {
    show(base); expect(q(".device, .tile button")).toBeNull();
  });
});

describe("the way back", () => {
  test("every screen but the home screen has a Back button at the start of its title, and it leads home", () => {
    const app = { startHidden: false, closeToTray: false, tellUpdates: false, openAtLogin: false, blockedByWindows: false }, other = { id: "3434:0b10", vendorId: 0x3434, productId: 0x0b10, kind: "keyboard" as const, brand: "Keychron", name: "Q1 HE" };
    for (const view of ["keyboard", "mouse", "other", "settings"] as const) {
      show({ ...base, view, app, keyboard: kb(), mouse: ms(), others: [other], other: { device: other, loading: false, error: null, note: null, facts: [], controls: null } });
      const back = qa("header .back"); expect(back, view).toHaveLength(1);
      expect([back[0].tagName, back[0].getAttribute("data-action"), back[0].getAttribute("aria-label")]).toEqual(["BUTTON", "home", "Back to your setup"]);
      expect(back[0]).toBe(q("header")!.firstElementChild);
    }
    show({ ...base, keyboard: kb(), mouse: ms() }); expect(q(".back")).toBeNull();
  });
});

describe("the battery level, live", () => {
  const at = (percent: number, charging = false) => ({ percent, charging });
  test("changes where it is shown, and touches nothing else on the page", () => {
    show({ ...base, keyboard: kb(), mouse: ms({ battery: at(48) }) });
    const card = q('[data-tile="mouse"]'), picture = q('[data-tile="mouse"] .stage3d'), side = q('.rail [data-action="open-mouse"]');
    expect(patchBattery(document.body, at(47))).toBe(true);
    expect(q("[data-battery] .battery-text")!.textContent).toBe("47%"); expect(q('.rail [data-battery-aside]')!.textContent).toBe("47%");
    expect([q('[data-tile="mouse"]'), q('[data-tile="mouse"] .stage3d'), q('.rail [data-action="open-mouse"]')]).toEqual([card, picture, side]);
  });
  test("plugging in turns it green with a bolt, unplugging turns it back", () => {
    show({ ...base, mouse: ms({ battery: at(12) }) });
    patchBattery(document.body, at(12, true)); expect(q("[data-battery]")!.hasAttribute("data-charging")).toBe(true); expect(qa(".bolt").length).toBe(2); expect(q(".battery-text")!.textContent).toBe("12%, charging");
    patchBattery(document.body, at(13)); expect(q("[data-battery]")!.hasAttribute("data-charging")).toBe(false); expect(q(".bolt")).toBeNull();
  });
  test("without a place for it, it says so, and the page has to be drawn", () => {
    show({ ...base, mouse: ms({ battery: null }) }); expect(patchBattery(document.body, at(50))).toBe(false);
  });
  test("on the mouse's own screen too", () => {
    show({ ...base, view: "mouse", mouse: ms({ battery: at(80) }) }); patchBattery(document.body, at(79)); expect(q("main [data-battery] .battery-text, .screen [data-battery] .battery-text")!.textContent).toBe("79%");
  });
});

describe("the home screen stands still", () => {
  const photo = (over = {}) => ({ src: "blob:x", w: 2178, h: 835, cutout: true, site: "wooting.io", colors: [], color: null, own: false, ...over });
  const none = ["[data-live]", "[data-part]", ".wave", "canvas"];
  test("with photos: one picture per device and nothing that follows the hands", () => {
    show({ ...base, keyboard: kb(), mouse: ms(), photos: { keyboard: photo(), mouse: photo({ site: "shop.g-wolves.com" }) } });
    for (const t of ["keyboard", "mouse"]) expect(qa(`[data-tile="${t}"] img`), t).toHaveLength(1);
    for (const sel of none) expect(q(sel), sel).toBeNull();
  });
  test("without photos: drawn, and just as still", () => {
    show({ ...base, keyboard: kb(), mouse: ms() });
    expect(q('[data-tile="keyboard"] svg.drawn-kb')).not.toBeNull(); expect(q('[data-tile="mouse"] .mouse3d')).not.toBeNull();
    expect(q('[data-tile="keyboard"] svg.drawn-kb')!.textContent).toContain("Esc");
    for (const sel of none) expect(q(sel), sel).toBeNull();
  });
  test("it is small: the whole page takes under 150 elements", () => {
    show({ ...base, keyboard: kb(), mouse: ms(), photos: { keyboard: photo(), mouse: photo() } });
    expect(qa("*").length).toBeLessThan(150);
  });
  test("the key colors don't change the picture, so an unlit key is not a black hole", () => {
    const lit = (c: string) => render({ ...base, keyboard: kb({ data: { ...kbData, colors: { 0x61: c } } as never }), photos: { keyboard: photo() } });
    expect(lit("#000000")).toBe(lit("#ffffff"));
  });
});

describe("photos", () => {
  const photo = (over = {}) => ({ src: "blob:x", w: 2178, h: 835, cutout: true, site: "wooting.io", colors: [], color: null, own: false, ...over });
  const other = { id: "3434:0b10", vendorId: 0x3434, productId: 0xb10, kind: "keyboard" as const, brand: "Keychron", name: "Q1 HE" };
  const settings = { ...base, view: "settings" as const };
  test("a photo with a real background lies on the desk as a print", () => {
    show({ ...base, mouse: ms(), photos: { mouse: photo({ cutout: false }) } });
    expect(q('[data-tile="mouse"] .print')).not.toBeNull();
  });
  test("on the mouse screen the Lycan photo lights up its buttons; your own picture does not pretend to know where they are", () => {
    show({ ...base, view: "mouse", mouse: ms(), photos: { mouse: photo({ site: "shop.g-wolves.com" }) } });
    for (const p of ["left", "right", "middle", "back", "forward"]) expect(q(`.ms-stage .mouse-real [data-part="${p}"]`), p).not.toBeNull();
    show({ ...base, view: "mouse", mouse: ms(), photos: { mouse: photo({ own: true }) } });
    expect(q(".mouse-real")).toBeNull(); expect(q(".part-lights [data-part]")).not.toBeNull();
  });
  test("settings say where each photo comes from, its colors, and offer a way to use your own", () => {
    show({ ...settings, keyboard: kb(), mouse: ms(), others: [other], look: { ...DEFAULT_LOOK, mat: "dusk", desk: null, photos: true }, photos: { keyboard: photo(), mouse: photo({ site: "shop.g-wolves.com", colors: ["Black", "Violet"], color: "Violet" }), "3434:0b10": photo({ own: true, site: "" }) } });
    const look = q("[data-look]")!;
    expect(look.textContent).toContain("wooting.io"); expect(look.textContent).toContain("shop.g-wolves.com");
    const color = q('select[data-edit="photoColor"][data-id="mouse"]') as HTMLSelectElement;
    expect(color.value).toBe("Violet"); expect(color.options).toHaveLength(2);
    expect(qa('[data-action="own-photo"]').map((b) => b.dataset.id)).toEqual(["keyboard", "mouse", "3434:0b10"]);
    expect(qa('[data-action="own-photo-clear"]').map((b) => b.dataset.id)).toEqual(["3434:0b10"]);
  });
  test("other devices show their photo on the home screen", () => {
    show({ ...base, others: [other], photos: { "3434:0b10": photo() } });
    expect(q('[data-tile="keyboard"] [data-action="open-other"] ~ .stage3d img, .other[data-action="open-other"] img')).not.toBeNull();
  });
  test("the mouse screen has the color picker under the picture, and none when there is nothing to pick", () => {
    show({ ...base, view: "mouse", mouse: ms(), photos: { mouse: photo({ site: "shop.g-wolves.com", colors: ["Violet", "Black"], color: "Black" }) } });
    const pick = q('.ms-stage select[data-edit="photoColor"][data-id="mouse"]') as HTMLSelectElement;
    expect(pick.value).toBe("Black"); expect(pick.options).toHaveLength(2);
    show({ ...base, view: "mouse", mouse: ms(), photos: { mouse: photo({ own: true }) } });
    expect(q('[data-edit="photoColor"]')).toBeNull();
  });
  test("photos can be switched off, and says what switching them on contacts", () => {
    show({ ...settings, look: { ...DEFAULT_LOOK, mat: "dusk", desk: null, photos: false } });
    expect((q('[data-edit="photos"]') as HTMLInputElement).checked).toBe(false);
    expect(q("[data-look]")!.textContent).toMatch(/maker's website/i);
  });
  test("a hostile site name or color stays text", () => {
    show({ ...settings, mouse: ms(), look: { ...DEFAULT_LOOK, mat: "dusk", desk: null, photos: true }, photos: { mouse: photo({ site: "<img src=x>", colors: ["<b>x</b>", "y"], color: "y" }) } });
    expect(q("[data-look] img, [data-look] b b")).toBeNull();
  });
});

describe("the settings screen", () => {
  const app = { openAtLogin: false, startHidden: false, closeToTray: false, tellUpdates: false, blockedByWindows: false };
  const box = (name: string) => q(`input[type="checkbox"][data-edit="${name}"]`) as HTMLInputElement;
  test("the bar on the left leads to every device and to the settings, from every screen, and shows where you are", () => {
    const other = { id: "1:2", vendorId: 1, productId: 2, kind: "mouse" as const, brand: "A", name: "B" };
    for (const [view, here] of [["home", "home"], ["keyboard", "open-keyboard"], ["mouse", "open-mouse"], ["other", "open-other"], ["settings", "settings"]] as const) {
      show({ ...base, view, app, keyboard: kb(), mouse: ms(), others: [other], other: { device: other, loading: false, error: null, note: null, facts: [], controls: null } });
      expect(qa(".rail [data-action]").map((b) => b.dataset.action), view).toEqual(["home", "open-keyboard", "open-mouse", "open-other", "settings"]);
      expect(qa('.rail [aria-current="page"]').map((b) => b.dataset.action), view).toEqual([here]);
      expect(q('.burger[data-action="rail"]')!.getAttribute("aria-controls"), view).toBe("rail");
    }
    show({ ...base, look: { ...DEFAULT_LOOK, rail: false } }); expect(q(".burger")!.getAttribute("aria-expanded")).toBe("false");
  });
  test("a small link to its maker sits at the end of every screen's top line", () => {
    for (const view of ["home", "keyboard", "mouse", "settings"] as const) {
      show({ ...base, view, app, keyboard: kb(), mouse: ms() });
      const by = q("header > a:last-child") as HTMLAnchorElement;
      expect([by.href, by.target, by.rel], view).toEqual(["https://x.com/kkaprei", "_blank", "noreferrer"]);
    }
  });
  test("text size, heavier letters and no movement", () => {
    show({ ...base, view: "settings", app, look: { ...DEFAULT_LOOK, textSize: 140, bold: true } });
    const size = q('input[type="range"][data-edit="textSize"]') as HTMLInputElement;
    expect([size.min, size.max, size.step, size.value]).toEqual(["80", "200", "10", "140"]);
    expect([box("bold").checked, box("calm").checked]).toEqual([true, false]);
  });
  test("a theme of your own: two colors, only asked for once it is chosen", () => {
    show({ ...base, view: "settings", app }); expect(q('[data-edit="customGround"]')).toBeNull();
    show({ ...base, view: "settings", app, look: { ...DEFAULT_LOOK, mat: "custom", custom: { ground: "#102030", accent: "#ffcc00" } } });
    expect(["customGround", "customAccent"].map((e) => (q(`[data-edit="${e}"]`) as HTMLInputElement).value)).toEqual(["#102030", "#ffcc00"]);
    expect(q('[data-theme="custom"]')!.getAttribute("aria-pressed")).toBe("true");
  });
  test("the glow: like the theme, your own color, or none", () => {
    const chosen = () => qa('[data-action="glow"][aria-pressed="true"], [data-glow-own][data-on]').map((e) => e.dataset.glow ?? "own");
    for (const [glow, is] of [[null, ""], ["off", "off"], ["#ff8800", "own"]] as const) { show({ ...base, view: "settings", app, look: { ...DEFAULT_LOOK, glow } }); expect(chosen()).toEqual([is]); }
  });
  test("offers every theme by name and marks the chosen one", () => {
    show({ ...base, view: "settings", app, look: { ...DEFAULT_LOOK, mat: "infected", desk: null, photos: true } });
    expect(qa('[data-action="theme"]').map((b) => b.dataset.theme)).toEqual([...THEMES.map((t) => t.id), "custom"]);
    for (const t of THEMES) expect(q(`[data-theme="${t.id}"]`)!.textContent).toContain(t.name);
    expect(qa('[data-action="theme"][aria-pressed="true"]').map((b) => b.dataset.theme)).toEqual(["infected"]);
  });
  test("the desk is chosen apart from the theme: like the theme, another one's, or your own color", () => {
    const chosen = () => qa('[data-action="desk"][aria-pressed="true"], [data-desk-own][data-on]').map((e) => e.dataset.desk ?? "own");
    show({ ...base, view: "settings", app, look: { ...DEFAULT_LOOK, mat: "tide", desk: null, photos: true } });
    expect(qa('[data-action="desk"]').map((b) => b.dataset.desk)).toEqual(["", ...THEMES.map((t) => t.id)]);
    expect(chosen()).toEqual([""]); expect(q('[data-action="theme"][aria-pressed="true"]')!.dataset.theme).toBe("tide");
    show({ ...base, view: "settings", app, look: { ...DEFAULT_LOOK, mat: "tide", desk: "infected", photos: true } }); expect(chosen()).toEqual(["infected"]);
    show({ ...base, view: "settings", app, look: { ...DEFAULT_LOOK, mat: "tide", desk: "#2f6fd0", photos: true } }); expect(chosen()).toEqual(["own"]);
    expect((q('input[type="color"][data-edit="deskColor"]') as HTMLInputElement).value).toBe("#2f6fd0");
  });
  test("start with Windows, start hidden, keep running after closing", () => {
    show({ ...base, view: "settings", app: { ...app, openAtLogin: true, closeToTray: true } });
    expect([box("openAtLogin").checked, box("startHidden").checked, box("closeToTray").checked]).toEqual([true, false, true]);
  });
  test("starting hidden only means something when it starts with Windows", () => {
    show({ ...base, view: "settings", app }); expect(box("startHidden").disabled).toBe(true);
    show({ ...base, view: "settings", app: { ...app, openAtLogin: true } }); expect(box("startHidden").disabled).toBe(false);
  });
  test("says so when Windows itself has the start switched off", () => {
    show({ ...base, view: "settings", app: { ...app, openAtLogin: true, blockedByWindows: true } });
    expect(document.body.textContent).toMatch(/Task Manager/);
    show({ ...base, view: "settings", app: { ...app, openAtLogin: true } });
    expect(document.body.textContent).not.toMatch(/Task Manager/);
  });
  test("updates: a button to look, what came of it, and a button to install", () => {
    const at = (update: object | null) => { show({ ...base, view: "settings", app, version: "0.9.1", update: update as never }); return q("[data-updates]")!; };
    expect(at(null).textContent).toContain("0.9.1"); expect(q('[data-action="update-check"]')!.textContent).toBe("Check for updates"); expect(q('[data-action="update-install"]')).toBeNull();
    at({ state: "checking" }); expect((q('[data-action="update-check"]') as HTMLButtonElement).disabled).toBe(true);
    expect(at({ state: "current" }).textContent).toMatch(/newest version/);
    expect(at({ state: "available", version: "1.0.0", notes: "- New <b>thing</b>" }).textContent).toContain("1.0.0"); expect(q("[data-updates] b b, [data-updates] .notes b")).toBeNull();
    expect(q('[data-action="update-install"]')).not.toBeNull(); expect(q("[data-updates] .notes")!.textContent).toContain("New <b>thing</b>");
    expect(at({ state: "downloading", version: "1.0.0", percent: 42 }).querySelector("progress")!.value).toBe(42); expect(q('[data-action="update-install"]')).toBeNull();
    at({ state: "error", error: "No connection." }); expect(q("[data-updates] .warn")!.textContent).toBe("No connection."); expect(q('[data-action="update-check"]')).not.toBeNull();
  });
  test("without the desktop program there is nothing to start or close", () => {
    show({ ...base, view: "settings", app: null });
    expect(box("openAtLogin")).toBeNull(); expect(qa('[data-action="theme"]').length).toBeGreaterThan(10);
  });
});

describe("messages", () => {
  test("a problem is announced as an alert, a success as a status", () => {
    show({ ...base, message: { text: "Nope", kind: "error" } });
    expect(q(".toast")?.getAttribute("role")).toBe("alert");
    show({ ...base, message: { text: "Saved", kind: "ok" } });
    expect(q(".toast")?.getAttribute("role")).toBe("status");
  });
});

describe("firmware wording", () => {
  test("a newer firmware than the release notes mention is not called a beta", () => {
    const m = kb(); m!.status!.firmwareVersion = "2.14.2";
    show({ ...base, view: "keyboard", keyboard: m });
    const t = q('[data-section="firmware"]')!.textContent!;
    expect(t).not.toMatch(/beta/i);
    expect(t).toMatch(/newer than/i);
  });
});

describe("cameras and controllers", () => {
  const model = { webhid: true, view: "home", keyboard: null, mouse: null, cameras: [{ id: "c1", name: "HD Pro Webcam C920", usb: null, nth: 0 }], pads: [{ id: "054c:0ce6", brand: "PlayStation", name: "DualSense Wireless Controller", vendorId: 0x054c, productId: 0x0ce6 }] } as unknown as HubModel;
  const page = (over: object = {}) => { const d = document.createElement("div"); d.innerHTML = render({ ...model, ...over }); return d; };
  test("lie with the other gear and are in the sidebar", () => {
    const d = page(); expect([...d.querySelectorAll(".other-list .other")].map((e) => e.textContent!.replace(/\s+/g, " ").trim())).toEqual(["HD Pro Webcam C920Camera", "PlayStation DualSense Wireless ControllerController"]);
    expect(d.querySelector('.rail [data-action="open-camera"][data-id="c1"]')).not.toBeNull(); expect(d.querySelector('.rail [data-action="open-pad"][data-id="054c:0ce6"]')).not.toBeNull();
  });
  test("the one that is open is marked in the sidebar and named on top", () => {
    const d = page({ view: "pad", pad: { controller: model.pads![0], pad: null, measuring: null, drift: null, round: null, power: 100, sense: null } });
    expect(d.querySelector('.rail [aria-current="page"]')!.textContent).toMatch(/DualSense/); expect(d.querySelector(".screen h1")!.textContent).toBe("PlayStation DualSense Wireless Controller");
  });
});

describe("Stream Decks", () => {
  test("lie with the other gear, say whether the hub runs them, and are in the sidebar", () => {
    const deck = { id: "0080-a", name: "Stream Deck MK.2", deck: { on: true, brightness: 70, pages: [{ name: "Page 1", keys: {} }, { name: "Two", keys: {} }] }, page: 0, state: "on" };
    const show = (over: object) => { const d = document.createElement("div"); d.innerHTML = render({ webhid: true, view: "home", keyboard: null, mouse: null, decks: [{ ...deck, ...over }] } as unknown as HubModel); return d; };
    expect(show({}).querySelector('.other[data-action="open-deck"]')!.textContent).toMatch(/Stream Deck MK\.2.*2 pages/); expect(show({ state: "off", deck: { ...deck.deck, on: false } }).querySelector('.other[data-action="open-deck"]')!.textContent).toMatch(/Not used by the hub/); expect(show({ state: "busy" }).querySelector(".other")!.textContent).toMatch(/In use by another program/); expect(show({}).querySelector('.rail [data-action="open-deck"][data-id="0080-a"]')).not.toBeNull();
  });
});
