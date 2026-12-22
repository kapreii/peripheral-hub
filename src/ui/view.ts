import { firmwareStatus } from "../core/firmware.ts";
import type { LatestFirmware } from "../core/firmware-source.ts";
import type { LycanSnapshot } from "../drivers/lycan/client.ts";
import type { LycanBattery } from "../drivers/lycan/protocol.ts";
import { DEFAULT_KEYBOARD_UI, renderKeyboardSection, type KeyboardData, type KeyboardUi } from "./keyboard-view.ts";
import { actionParts, BUTTON_SLOTS, LOD_LEVELS_MM, POLLING_RAW, type LycanAction } from "../drivers/lycan/protocol.ts";
import { DEBOUNCE_PRESS_MAX, DEBOUNCE_RELEASE_MAX, DPI_MAX, DPI_MIN, FIRE_INTERVAL_MIN, MAX_STAGES, WHEEL_DEBOUNCE_MAX } from "../drivers/lycan/validate.ts";
import type { AnyDevice } from "../core/all-devices.ts";
import type { GenericControl } from "../core/generic.ts";
import { shortcutLabel, USB_KEYS } from "../core/usb-keys.ts";
import { colorPicker, keyboardArt, matArt, mouseArt, mouseStill, type LookRow, type PhotoView } from "./desk.ts";
import { settingsScreen, type AppView } from "./settings-view.ts";
import type { DeskChoice, ThemeId } from "./themes.ts";
import { esc, MOUSE_3D, MOUSE_TESTER, select, slider, stepped, toggle } from "./parts.ts";

export interface KeyboardStatusView {
  firmwareVersion: string | null;
  activeProfile: number | null;
  profileCount: number | null;
  profileNames: readonly (string | null)[];
  actuationMm: number | null;
  rapidTriggerEnabled: boolean | null;
  rapidTriggerSensitivityMm: number | null;
}

export interface MouseUi {
  /** DPI stages whose X and Y are set apart on screen. */
  split: number[];
  /** Button waiting for a keyboard shortcut to be pressed. */
  capturing: string | null;
}
export const DEFAULT_MOUSE_UI: MouseUi = { split: [], capturing: null };
export interface OtherView {
  device: AnyDevice;
  loading: boolean;
  error: string | null;
  note: string | null;
  facts: string[];
  /** null when no driver knows this device. */
  controls: GenericControl[] | null;
}

/** `mat` is the theme; it kept its name so that saved choices still count. */
export interface Look { mat: ThemeId; desk: DeskChoice; photos: boolean }
export const DEFAULT_LOOK: Look = { mat: "dusk", desk: null, photos: true };

export interface HubModel {
  webhid: boolean;
  view: "home" | "keyboard" | "mouse" | "other" | "settings";
  keyboard: {
    name: string;
    configurable: boolean;
    /** Its settings are being read for the first time. */
    loading?: boolean;
    error: string | null;
    status: KeyboardStatusView | null;
    latestFirmware: LatestFirmware | null;
    data?: KeyboardData | null;
    ui?: KeyboardUi;
  } | null;
  mouse: { name: string; configurable: boolean; loading?: boolean; error: string | null; state: LycanSnapshot | null; battery?: LycanBattery | null } | null;
  message?: { text: string; kind: "ok" | "error" } | null;
  mouseUi?: MouseUi;
  /** Keyboards and mice of other brands. */
  others?: readonly AnyDevice[];
  /** The one of them whose screen is open. */
  other?: OtherView | null;
  /** Product photos by "keyboard", "mouse" or another device's id. */
  photos?: Record<string, PhotoView | undefined>;
  look?: Look;
  /** Starting and closing; null outside the desktop program. */
  app?: AppView | null;
  version?: string;
  /** The first look for devices has not finished. */
  scanning?: boolean;
  /** Set for the first draw after changing screens. */
  fade?: boolean;
}

const DPI_PRESETS = [400, 800, 1600, 3200, 6400, 10000, 20000, 40000];

/** What a mouse button can do, grouped like mouse.xyz. Media codes are USB consumer usages. */
const ACTIONS: [group: string, options: [string, string][]][] = [
  ["Mouse", [["left", "Left Click"], ["right", "Right Click"], ["middle", "Wheel Click"], ["back", "Back"], ["forward", "Forward"], ["disabled", "Disabled"]]],
  ["DPI and polling", [["dpiCycle", "DPI Cycle"], ["dpiUp", "DPI Up"], ["dpiDown", "DPI Down"], ["pollingCycle", "Polling rate cycle"]]],
  ["Scroll", [["scrollUp", "Scroll up"], ["scrollDown", "Scroll down"]]],
  ["Media and apps", [["media:205", "Play / Pause"], ["media:181", "Next track"], ["media:182", "Previous track"], ["media:183", "Stop"], ["media:233", "Volume up"], ["media:234", "Volume down"],
    ["media:226", "Mute"], ["media:387", "Media player"], ["media:402", "Calculator"], ["media:404", "This PC"], ["media:406", "Browser"], ["media:547", "Browser home"], ["media:551", "Refresh"], ["media:394", "Mail"]]],
];
const BUTTON_LABELS: Record<string, string> = {
  left: "Left button", right: "Right button", middle: "Wheel button", back: "Back side button", forward: "Forward side button",
};

/** Battery meter; mouse.xyz shows 99% while charging and colours below 20 / 50 %. */
function batteryMeter(b: LycanBattery | null | undefined): string {
  if (!b) return "";
  const shown = b.charging && b.percent === 100 ? 99 : b.percent;
  const level = shown < 20 ? "low" : shown < 50 ? "mid" : "high";
  return `<span class="battery" data-battery data-level="${level}"><meter min="0" max="100" low="20" high="50" optimum="100" value="${shown}"></meter><span class="cell" aria-hidden="true"><i style="width:${shown}%"></i></span>
<span class="battery-text">${shown}%${b.charging ? " · Charging" : ""}</span></span>`;
}

const COG = `<button class="cog" data-action="settings" aria-label="Settings" title="Settings"><svg class="ico" viewBox="0 0 28 28" aria-hidden="true"><path d="M12.2 3.5h3.6l.7 3 2.2.9 2.6-1.6 2.5 2.5-1.6 2.6.9 2.2 3 .7v3.6l-3 .7-.9 2.2 1.6 2.6-2.5 2.5-2.6-1.6-2.2.9-.7 3h-3.6l-.7-3-2.2-.9-2.6 1.6-2.5-2.5 1.6-2.6-.9-2.2-3-.7v-3.6l3-.7.9-2.2-1.6-2.6 2.5-2.5 2.6 1.6 2.2-.9z" transform="translate(0 -1.6)"/><circle cx="14" cy="14" r="4.2"/></svg></button>`;

function settings(m: HubModel): string {
  const photo = (id: string) => m.photos?.[id] ?? null;
  const rows: LookRow[] = [...(m.keyboard ? [{ id: "keyboard", name: m.keyboard.name, photo: photo("keyboard") }] : []), ...(m.mouse ? [{ id: "mouse", name: m.mouse.name, photo: photo("mouse") }] : []),
    ...(m.others ?? []).map((o) => ({ id: o.id, name: fullName(o), photo: photo(o.id) }))];
  return `${back("Settings", { action: "settings-back", cog: false })}${settingsScreen(m.app ?? null, m.look ?? DEFAULT_LOOK, rows, esc(m.version ?? ""))}`;
}

function home(m: HubModel): string {
  const kb = m.keyboard;
  const mouse = m.mouse;
  const update = kb?.status && kb.latestFirmware
    && firmwareStatus(kb.status.firmwareVersion, kb.latestFirmware.firmware) === "update-available";
  const tile = (slot: "keyboard" | "mouse", device: { name: string; loading?: boolean; error?: string | null } | null, art: string, extra = "") => {
    const stage = `<span class="stage3d">${art}</span>`;
    return device
      ? `<button class="tile" data-tile="${slot}" data-action="open-${slot}">${stage}<span class="plate"><span class="name">${esc(device.name)}<svg class="ico go" viewBox="0 0 28 28" aria-hidden="true"><path d="M11 6l8 8-8 8"/></svg></span>${extra}${device.loading ? `<span class="small">Reading its settings…</span>` : device.error ? `<span class="warn">${esc(device.error)}</span>` : ""}</span></button>`
      : `<div class="tile empty" data-tile="${slot}">${stage}<span class="plate"><span class="name">${m.scanning ? "Looking…" : "Not detected"}</span></span></div>`;
  };
  const d = kb?.data, profile = d && d.activeProfile !== null ? d.profileNames[d.activeProfile] ?? `Profile ${d.activeProfile + 1}` : null;
  const kbFacts = !d ? "" : `<span class="facts">${profile ? `<span class="fact sky">${esc(profile)}</span>` : ""}${d.baseActuationMm !== null ? `<span class="fact teal">${d.baseActuationMm.toFixed(1)} mm actuation</span>` : ""}${d.baseRapidEnabled ? `<span class="fact amber">Rapid Trigger</span>` : ""}</span>`;
  const st = mouse?.state;
  const msFacts = !st ? "" : `<span class="facts"><span class="fact rose">${st.stages[st.activeStage]?.x ?? "?"} DPI</span>${st.pollingHz ? `<span class="fact sky">${st.pollingHz} Hz</span>` : ""}</span>`;
  const others = m.others ?? [], photo = (id: string) => m.photos?.[id] ?? null;
  const otherArt = (o: AnyDevice) => { const p = photo(o.id); return p ? `<span class="thumb-photo"><img src="${esc(p.src)}" alt="" decoding="sync"></span>` : OTHER_ICON[o.kind]; };
  return `<header><h1>Peripheral Hub</h1>
${m.webhid ? `<button data-action="rescan">Rescan devices</button>` : ""}${COG}</header>
${m.webhid ? "" : `<p class="warn">The hub can't reach USB devices from here. Close this window and start Peripheral Hub.exe.</p>`}
<main class="tiles desk">${matArt}
${tile("keyboard", kb, keyboardArt(kb ? photo("keyboard") : null), kbFacts + (update ? `<span class="badge">Firmware update available</span>` : ""))}
${tile("mouse", mouse, mouseStill(mouse ? photo("mouse") : null), msFacts + batteryMeter(mouse?.battery))}
</main>
${others.length ? `<section class="others"><h2>Also plugged in</h2><div class="other-list">${others.map((o) => `<button class="other" data-action="open-other" data-id="${esc(o.id)}">${otherArt(o)}<span><b>${esc(fullName(o))}</b><span class="small">${o.kind === "mouse" ? "Mouse" : "Keyboard"}</span></span></button>`).join("")}</div></section>` : ""}
${kb && mouse ? "" : `<p class="hint">The hub finds keyboards and mice of any brand and detects them automatically when you plug one in.</p>`}`;
}
const fullName = (o: AnyDevice) => `${o.brand} ${o.name}`.trim();
const OTHER_ICON = {
  keyboard: `<svg class="ico" viewBox="0 0 44 28" aria-hidden="true"><rect x="2" y="4" width="40" height="20" rx="4"/><path d="M8 10h3m4 0h3m4 0h3m4 0h3M8 15h3m4 0h3m4 0h3m4 0h3M14 20h16"/></svg>`,
  mouse: `<svg class="ico" viewBox="0 0 44 28" aria-hidden="true"><rect x="14" y="1" width="16" height="26" rx="8"/><path d="M22 1v10M14 11h16"/></svg>`,
};

/** The main block of a full-size keyboard, to see which keys arrive. */
const TESTER_ROWS = [
  "Escape :1 F1 F2 F3 F4 :0.5 F5 F6 F7 F8 :0.5 F9 F10 F11 F12 PrintScreen ScrollLock Pause :1 :1 :1 :1",
  "Backquote Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 Minus Equal Backspace:2 Insert Home PageUp NumLock NumpadDivide NumpadMultiply NumpadSubtract",
  "Tab:1.5 KeyQ KeyW KeyE KeyR KeyT KeyY KeyU KeyI KeyO KeyP BracketLeft BracketRight Backslash:1.5 Delete End PageDown Numpad7 Numpad8 Numpad9 NumpadAdd",
  "CapsLock:1.75 KeyA KeyS KeyD KeyF KeyG KeyH KeyJ KeyK KeyL Semicolon Quote Enter:2.25 :1 :1 :1 Numpad4 Numpad5 Numpad6 :1",
  "ShiftLeft:2.25 KeyZ KeyX KeyC KeyV KeyB KeyN KeyM Comma Period Slash ShiftRight:2.75 :1 ArrowUp :1 Numpad1 Numpad2 Numpad3 NumpadEnter",
  "ControlLeft:1.25 MetaLeft:1.25 AltLeft:1.25 Space:6.25 AltRight:1.25 MetaRight:1.25 ContextMenu:1.25 ControlRight:1.25 ArrowLeft ArrowDown ArrowRight Numpad0:2 NumpadDecimal :1",
];
const MODIFIER_LABEL: Record<string, string> = { ShiftLeft: "Shift", ShiftRight: "Shift", ControlLeft: "Ctrl", ControlRight: "Ctrl", AltLeft: "Alt", AltRight: "Alt", MetaLeft: "Win", MetaRight: "Win" };
const CODE_LABEL = new Map(USB_KEYS.map(([code, , label]) => [code, label.replace(/^Num (?=.$)/, "")]));
const KEY_TESTER = `<div class="tester" data-tester="keyboard"><div class="kb tester-kb">${TESTER_ROWS.map((row) => `<div class="kb-row">${row.split(" ").map((spec) => {
  const [code, w = "1"] = spec.split(":");
  return code ? `<span class="key" style="--w:${w}" data-code="${code}"><i class="fill"></i><span class="cap">${esc(MODIFIER_LABEL[code] ?? CODE_LABEL.get(code) ?? code)}</span></span>` : `<span class="gap" style="--w:${w}"></span>`;
}).join("")}</div>`).join("")}</div>
<p class="hint">Press keys to test them. Keys that worked keep a mark until you leave this screen. Windows keeps a few for itself, such as the Windows key and Print Screen.</p></div>`;

/** For photos whose buttons the hub can't point at: one light per button. */
const PART_LIGHTS = `<div class="part-lights" aria-hidden="true">${[["left", "Left"], ["right", "Right"], ["middle", "Wheel"], ["back", "Back"], ["forward", "Forward"]].map(([p, n]) => `<span data-part="${p}">${n}</span>`).join("")}</div>`;

function otherSection(m: HubModel): string {
  const o = m.other!, name = fullName(o.device);
  const control = (c: GenericControl) => {
    const id = `data-id="${c.id}"`;
    switch (c.kind) {
      case "steps": return stepped("generic", c.label, c.values, c.value, c.unit, id);
      case "slider": return slider("generic", c.label, { min: c.min, max: c.max, step: c.step, value: c.value, unit: c.unit, extra: id });
      case "toggle": return toggle("generic", c.label, c.value, id);
      case "choice": return select("generic", c.label, c.options, c.value, id);
    }
  };
  const settings = o.loading ? `<p class="hint">Reading the ${o.device.kind}…</p>`
    : o.error ? `<p class="warn">${esc(o.error)}</p><p>You can still test it below.</p>`
    : o.controls === null ? `<p>The hub recognises this ${o.device.kind} but can't change its settings: no open driver exists for it. Use its own program for that. You can still test it below.</p>`
    : o.controls.length === 0 ? `<p>The driver for this ${o.device.kind} can read it but offers no settings to change here.</p>`
    : o.controls.map(control).join("");
  const pic = m.photos?.[o.device.id] ?? null;
  return `${back(name, { photo: pic })}
<div class="ms-layout" data-hue="other"><section class="hue-sky">
<h2>Settings</h2>${o.facts.length ? `<p class="facts">${o.facts.map((f) => `<span class="fact sky">${esc(f)}</span>`).join("")}</p>` : ""}${o.note ? `<p class="hint">${esc(o.note)}</p>` : ""}
${settings}${o.controls?.length ? `<p class="hint">These settings go through a driver from the open-source OpenMouse project. The hub reads the device again after each change and tells you when it did not keep a value.</p>` : ""}</section>
<section class="hue-teal"><h2>Test</h2>${o.device.kind === "mouse" ? `<div class="test-row">${MOUSE_3D}${MOUSE_TESTER}</div>` : KEY_TESTER}</section></div>`;
}

function back(title: string, { extra = "", photo, action = "home", cog = true }: { extra?: string; photo?: PhotoView | null; action?: string; cog?: boolean } = {}): string {
  return `<header><button class="back" data-action="${action}"><svg class="ico" viewBox="0 0 28 28" aria-hidden="true"><path d="M17 6l-8 8 8 8"/></svg>Back</button>${photo ? `<span class="thumb-photo"><img src="${esc(photo.src)}" alt="" decoding="sync"></span>` : ""}<h1>${esc(title)}</h1>${extra}${cog ? COG : ""}</header>`;
}

function keyboardSection(m: HubModel): string {
  const kb = m.keyboard!;
  if (kb.loading) return `${back(kb.name)}<p class="hint">Reading the keyboard…</p>`;
  if (!kb.configurable || !kb.status) {
    return `${back(kb.name)}<p class="warn">${esc(kb.error ?? "The hub recognised this keyboard, but it can't change this board's settings yet.")}</p>`;
  }
  const s = kb.status;
  const state = firmwareStatus(s.firmwareVersion, kb.latestFirmware?.firmware ?? null);
  const fwText = {
    "update-available": `Update available. Install it with Wootility.`,
    "up-to-date": "Up to date.",
    ahead: "Yours is newer than the newest one in Wooting's release notes, so there is nothing to update to.",
    unknown: kb.latestFirmware?.error ? `Could not check: ${esc(kb.latestFirmware.error)}` : "Could not check.",
  }[state];
  const short = { "update-available": "Update available", "up-to-date": "Up to date", ahead: "Nothing newer", unknown: "Could not check" }[state];
  const firmware = `<details class="firmware" data-section="firmware"${state === "update-available" ? " data-update" : ""}><summary>Firmware <b>${esc(s.firmwareVersion ?? "unknown")}</b> <span>${short}</span></summary>
<div><p>Newest in the release notes: <b>${esc(kb.latestFirmware?.firmware ?? "unknown")}</b></p><p>${fwText}</p>
${kb.latestFirmware?.url ? `<p class="small">Source: <a href="${esc(kb.latestFirmware.url)}" target="_blank" rel="noreferrer">Wootility ${esc(kb.latestFirmware.wootility)} release notes</a></p>` : ""}</div></details>`;
  return `${back(kb.name, { extra: firmware, photo: m.photos?.keyboard })}
${kb.data ? renderKeyboardSection(kb.data, kb.ui ?? DEFAULT_KEYBOARD_UI) : `<p class="hint">Reading the keyboard…</p>`}`;
}

function actionLabel(action: string): string {
  const p = actionParts(action);
  if (p?.[0] === "key") return `Shortcut: ${shortcutLabel(p[1], p[2])}`;
  if (p?.[0] === "media") return `Media key ${p[1]}`;
  return "Set in mouse.xyz (kept as it is)";
}

function bindingRow(button: string, current: LycanAction | null, locked: boolean, ui: MouseUi): string {
  const known = ACTIONS.some(([, list]) => list.some(([v]) => v === current));
  const fire = current?.startsWith("fire:") ? actionParts(current) : null;
  const special: [string, string, boolean][] = [[fire ? current! : "fire:10:3", "Rapid fire", !!fire], ["shortcut", "Keyboard shortcut…", false]];
  if (current && !known && !fire) special.push([current, actionLabel(current), true]);
  const option = (v: string, name: string, on: boolean) => `<option value="${esc(v)}"${on ? " selected" : ""}${locked && v !== "left" ? " disabled" : ""}>${esc(name)}</option>`;
  const groups = ACTIONS.map(([g, list]) => `<optgroup label="${g}">${list.map(([v, n]) => option(v, n, v === current)).join("")}</optgroup>`).join("")
    + `<optgroup label="Special">${special.map(([v, n, on]) => option(v, n, on)).join("")}</optgroup>`;
  const extra = `data-button="${button}"`;
  const more = ui.capturing === button
    ? `<div class="capture" role="status"><b>Press the keys now</b>, for example Ctrl + C. <button data-action="capture-cancel">Cancel</button></div>`
    : fire ? `<div class="fire">${slider("fireInterval", "Time between clicks", { min: FIRE_INTERVAL_MIN, max: 255, step: 1, value: Number(fire[1]), unit: "ms", extra })}${slider("fireCount", "Clicks per press", { min: 1, max: 255, step: 1, value: Number(fire[2]), extra })}</div>` : "";
  return `<div class="binding" data-button-row="${button}"><label><span>${BUTTON_LABELS[button]}</span> <select data-edit="button" ${extra}>${current ? "" : `<option value="" selected disabled>Not read</option>`}${groups}</select></label>${locked ? `<span class="small">Locked: your only Left Click</span>` : ""}${more}</div>`;
}

/** Press / release pairs mouse.xyz offers for this mouse. */
const DEBOUNCE_LEVELS = [[3, 10], [5, 10], [10, 15], [10, 20], [15, 25], [15, 40]] as const;

function mouseSection(m: HubModel): string {
  const mouse = m.mouse!, ui = m.mouseUi ?? DEFAULT_MOUSE_UI;
  if (mouse.loading) return `${back(mouse.name)}<p class="hint">Reading the mouse…</p>`;
  if (!mouse.configurable || !mouse.state) {
    return `${back(mouse.name)}<p class="warn">${esc(mouse.error ?? "The hub recognised this mouse, but it can't change this mouse's settings yet.")}</p>`;
  }
  const s = mouse.state;
  const leftCount = s.bindings.filter((b) => b === "left").length;
  const rates = Object.keys(POLLING_RAW).map(Number).sort((a, b) => a - b);
  const stages = s.stages.map((st, i) => {
    const split = st.x !== st.y || ui.split.includes(i);
    const dpi = (edit: string, axis: string, value: number) => slider(edit, `Stage ${i + 1} DPI${axis}`, { hideLabel: !axis, dpiScale: true, min: 50, max: DPI_MAX, step: 50, value, unit: "DPI", extra: `data-stage="${i}"${split ? ` data-split="1"` : ""}`, numberMin: DPI_MIN, numberStep: 1 });
    return `<li class="stage${i === s.activeStage ? " active" : ""}"><div class="stage-head">
<label class="stage-pick"><input type="radio" name="active" data-edit="activeStage" value="${i}"${i === s.activeStage ? " checked" : ""}> Stage ${i + 1}</label>
${st.x !== st.y ? `<button class="chip" data-action="dpi-join" data-stage="${i}">Use X for both</button>` : `<button class="chip" data-action="dpi-split" data-stage="${i}" aria-pressed="${split}">X and Y apart</button>`}</div>
${dpi("dpi", split ? ", side to side (X)" : "", st.x)}${split ? dpi("dpiY", ", up and down (Y)", st.y) : ""}
<div class="chips">${DPI_PRESETS.map((d) => `<button class="chip" data-action="dpi-preset" data-stage="${i}" data-value="${d}" aria-pressed="${d === st.x && d === st.y}">${d}</button>`).join("")}</div></li>`;
  }).join("");
  const levels = DEBOUNCE_LEVELS.map(([p, r]) => `<button class="chip" data-action="debounce-level" data-press="${p}" data-release="${r}" aria-pressed="${p === s.debounce.press && r === s.debounce.release}">${p} / ${r}</button>`).join("");
  return `${back(mouse.name)}
<div class="ms-layout"><aside class="ms-stage">${mouseArt(m.photos?.mouse ?? null, /lycan/i.test(mouse.name))}${m.photos?.mouse && (m.photos.mouse.own || !m.photos.mouse.cutout || !/lycan/i.test(mouse.name)) ? PART_LIGHTS : ""}
${colorPicker("mouse", m.photos?.mouse)}
<div class="battery-section">${batteryMeter(mouse.battery) || `<p class="small">Battery level not available.</p>`}</div>${MOUSE_TESTER}</aside>
<div class="ms-main">
<section class="hue-rose"><h2>DPI</h2><ul class="stages">${stages}</ul>
<div class="chips">${s.stageCount < MAX_STAGES ? `<button data-action="stage-add">Add a stage</button>` : ""}${s.stageCount > 1 ? `<button data-action="stage-remove">Remove the last stage</button>` : ""}</div></section>
<section class="hue-sky"><h2>Polling rate</h2>${stepped("polling", "Report rate", rates, s.pollingHz, " Hz")}
<p class="hint">Higher rates use more battery and more of the processor.</p></section>
<section class="hue-lilac"><h2>Buttons</h2>
${BUTTON_SLOTS.map((b, i) => bindingRow(b, s.bindings[i], s.bindings[i] === "left" && leftCount <= 1, ui)).join("")}
${toggle("spdtLeft", "Left button SPDT", s.spdt.left)}
${toggle("spdtRight", "Right button SPDT", s.spdt.right)}</section>
<section class="hue-amber"><h2>Click filtering</h2>
${slider("debouncePress", "Press debounce", { min: 0, max: DEBOUNCE_PRESS_MAX, step: 1, value: s.debounce.press, unit: "ms" })}
${slider("debounceRelease", "Release debounce", { min: 0, max: DEBOUNCE_RELEASE_MAX, step: 1, value: s.debounce.release, unit: "ms" })}
<div class="chips"><span class="label">Press / release</span>${levels}</div>
${slider("wheelDebounce", "Wheel debounce", { min: 0, max: WHEEL_DEBOUNCE_MAX, step: 1, value: s.wheelDebounce, unit: "ms" })}
<p class="hint">Debounce ignores the tiny bounces of a switch. Lower is faster; raise it if one click counts as two.</p></section>
<section class="hue-teal"><h2>Sensor</h2>
${stepped("lod", "Lift-off distance", LOD_LEVELS_MM, s.lodMm, " mm")}
${slider("angle", "Sensor angle", { min: -30, max: 30, step: 1, value: s.angle, unit: "°" })}
${slider("sensorPos", "Sensor center position", { min: -100, max: 101, step: 1, value: s.sensorPos })}
${toggle("motionSync", "Motion Sync", s.motionSync)}
${toggle("angleSnap", "Angle snapping (straightens your lines)", s.angleSnap)}
${toggle("competitive", "Competitive mode", s.competitive)}</section>
<section class="hue-mint"><h2>Power and range</h2>
${slider("sleep", "Sleep after", { min: 30, max: 600, step: 10, value: s.sleepSeconds, unit: "s" })}
${toggle("longRange", "Long distance mode", s.longRange)}</section></div></div>`;
}

export function render(m: HubModel): string {
  const body = m.view === "settings" ? settings(m) : m.view === "keyboard" && m.keyboard ? keyboardSection(m)
    : m.view === "mouse" && m.mouse ? mouseSection(m)
    : m.view === "other" && m.other ? otherSection(m)
    : home(m);
  return `<div class="screen${m.fade ? " fade" : ""}" data-view="${m.view}">${body}</div>${m.message ? `<p class="toast${m.message.kind === "error" ? " bad" : ""}" role="${m.message.kind === "error" ? "alert" : "status"}">${esc(m.message.text)}</p>` : ""}`;
}
