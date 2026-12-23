import type { SoundGear } from "../gear/catalog.ts";
import type { HeadsetNow } from "../gear/sound-screen.ts";
import type { Camera, CameraView } from "../gear/camera-screen.ts";
import type { Controller } from "../gear/controllers.ts";
import type { PadView } from "../gear/pad-screen.ts";
import type { DeckView } from "../../electron/deck/service.ts";
import type { DeckScreenView } from "../gear/deck-screen.ts";
import { deckScreen } from "./deck-view.ts";
import { cameraScreen } from "./camera-view.ts";
import { padScreen } from "./pad-view.ts";
import type { BackupContents } from "../../electron/backup.ts";
import { batteryText, soundScreen, type SoundView } from "./sound-view.ts";
import { firmwareStatus } from "../core/firmware.ts";
import type { LatestFirmware } from "../core/firmware-source.ts";
import type { LycanSnapshot } from "../drivers/lycan/client.ts";
import type { LycanBattery } from "../drivers/lycan/protocol.ts";
import { DEFAULT_KEYBOARD_UI, renderKeyboardSection, type KeyboardData, type KeyboardUi } from "./keyboard-view.ts";
import { actionParts, BUTTON_SLOTS, DEBOUNCE_LEVELS, LOD_LEVELS_MM, POLLING_RAW, type LycanAction } from "../drivers/lycan/protocol.ts";
import { DEBOUNCE_PRESS_MAX, DEBOUNCE_RELEASE_MAX, DPI_MAX, DPI_MIN, FIRE_INTERVAL_MIN, MAX_STAGES, WHEEL_DEBOUNCE_MAX } from "../drivers/lycan/validate.ts";
import type { AnyDevice } from "../core/all-devices.ts";
import type { GenericControl } from "../core/generic.ts";
import { shortcutLabel, USB_KEYS } from "../core/usb-keys.ts";
import { colorPicker, keyboardArt, mouseArt, mouseStill, thumb, type LookRow, type PhotoView } from "./desk.ts";
import type { UpdateView } from "../../electron/updater.ts";
import { settingsScreen, type AppView } from "./settings-view.ts";
import { DEFAULT_LOOK, type Look } from "./look.ts";
import { esc, MOUSE_3D, mouseTester, select, slider, stepped, toggle } from "./parts.ts";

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
  /** Counting reports, since the button was pressed. */
  tracking?: boolean;
  /** Exact debounce times instead of levels; unset: whatever fits the mouse. */
  diy?: boolean;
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
  /** Everything it last reported, as its driver gives it. */
  status?: unknown;
}

export interface HubModel {
  webhid: boolean;
  view: "home" | "keyboard" | "mouse" | "other" | "sound" | "camera" | "pad" | "deck" | "settings";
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
  /** Microphones, headsets, audio interfaces and the PC's own sound. */
  gear?: readonly SoundGear[];
  /** What a headset's dongle says, by the device's id. */
  headsets?: (id: string) => HeadsetNow | null;
  /** The one of them whose screen is open. */
  sound?: SoundView | null;
  cameras?: readonly Camera[]; camera?: CameraView | null;
  /** Game controllers. */
  pads?: readonly Controller[]; pad?: PadView | null;
  decks?: readonly DeckView[]; deck?: DeckScreenView | null;
  /** Product photos by "keyboard", "mouse" or another device's id. */
  photos?: Record<string, PhotoView | undefined>;
  look?: Look;
  /** Starting and closing; null outside the desktop program. */
  app?: AppView | null;
  version?: string;
  /** What the last look for a newer version said. */
  update?: UpdateView | null;
  /** A newer version that is out, for who wants to be told. */
  newVersion?: string | null;
  /** A backup that was opened and waits for a yes. */
  backup?: BackupContents | null;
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

const shownPercent = (b: LycanBattery) => (b.charging && b.percent === 100 ? 99 : b.percent);
const BOLT = `<svg class="bolt" viewBox="0 0 12 16"><path d="M7.4.8L1.6 9h3.7l-.9 6.2L10.4 7H6.6z"/></svg>`;
/** Battery meter; mouse.xyz shows 99% while charging and colours below 20 / 50 %. On the cable it is green with a bolt, however empty. */
function batteryMeter(b: LycanBattery | null | undefined): string {
  if (!b) return "";
  const shown = shownPercent(b);
  const level = shown < 20 ? "low" : shown < 50 ? "mid" : "high";
  return `<span class="battery" data-battery data-level="${level}"${b.charging ? " data-charging" : ""}><meter min="0" max="100" low="20" high="50" optimum="100" value="${shown}"></meter><span class="cell" aria-hidden="true"><i style="width:${shown}%"></i>${b.charging ? BOLT : ""}</span>
<span class="battery-text">${shown}%${b.charging ? ", charging" : ""}</span></span>`;
}

const batteryAside = (b: LycanBattery) => `${b.charging ? BOLT : ""}${shownPercent(b)}%`;
/** Shows a new battery level wherever one is on the page. Nothing else is touched, so a card under the pointer stays up. */
export function patchBattery(root: ParentNode, b: LycanBattery): boolean {
  const meters = root.querySelectorAll("[data-battery]"), asides = root.querySelectorAll("[data-battery-aside]");
  meters.forEach((m) => { m.outerHTML = batteryMeter(b); });
  asides.forEach((a) => { a.innerHTML = batteryAside(b); });
  return meters.length + asides.length > 0;
}

const icon = (inner: string) => `<svg class="ico" viewBox="0 0 28 28" aria-hidden="true">${inner}</svg>`;
const NAV = {
  home: icon('<rect x="4" y="5" width="20" height="12" rx="2.5"/><path d="M14 17v6M9 23h10"/>'),
  keyboard: icon('<rect x="3" y="7" width="22" height="14" rx="3"/><path d="M7.5 12h.01M12 12h.01M16.5 12h.01M20.5 12h.01M9.5 16.5h9"/>'),
  mouse: icon('<rect x="8" y="3" width="12" height="22" rx="6"/><path d="M14 8v4"/>'),
  mic: icon('<rect x="10.5" y="3" width="7" height="13" rx="3.5"/><path d="M6.5 13a7.5 7.5 0 0 0 15 0M14 20.5V25M10 25h8"/>'),
  headset: icon('<path d="M5 17v-3a9 9 0 0 1 18 0v3"/><rect x="4" y="16" width="4.5" height="7" rx="2"/><rect x="19.5" y="16" width="4.5" height="7" rx="2"/><path d="M22 23c0 2-2.5 2.5-5 2.5"/>'),
  interface: icon('<rect x="3" y="8" width="22" height="12" rx="2.5"/><circle cx="9" cy="14" r="2.6"/><circle cx="17" cy="14" r="2.6"/><path d="M22 12v4"/>'),
  speakers: icon('<path d="M5 11v6h4l6 5V6l-6 5z"/><path d="M19 10.5a5 5 0 0 1 0 7M22 7.5a9 9 0 0 1 0 13"/>'),
  camera: icon('<circle cx="14" cy="11" r="8"/><circle cx="14" cy="11" r="3.2"/><path d="M9 24.5h10M14 19v5.5"/>'),
  pad: icon('<path d="M9 8h10c3.6 0 5.2 2.4 5.9 6.2l.8 4.3c.6 3.4-3.2 4.7-5 1.7L19.3 18H8.7l-1.4 2.2c-1.8 3-5.6 1.7-5-1.7l.8-4.3C3.800 10.400 5.400 8 9 8z"/><path d="M8 13h3M9.5 11.5v3M18 11.800h.01M20 14h.01"/>'),
  deck: icon('<rect x="3" y="6" width="22" height="16" rx="3"/><path d="M8 11h2M13 11h2M18 11h2M8 17h2M13 17h2M18 17h2"/>'),
  settings: icon('<path d="M4 9h12M22 9h2M4 19h2M12 19h12"/><circle cx="19" cy="9" r="3"/><circle cx="9" cy="19" r="3"/>'),
};

/** Opens and closes the bar. It never moves, so a second press puts back what the first one did. */
const burger = (m: HubModel) => `<button class="burger" data-action="rail" aria-controls="rail" aria-expanded="${(m.look ?? DEFAULT_LOOK).rail}" aria-label="Menu" title="Menu"><svg class="ico" viewBox="0 0 28 28" aria-hidden="true"><path d="M5 8h18M5 14h18M5 20h18"/></svg></button>`;

/** The bar on the left: every device and the settings, from every screen. */
function rail(m: HubModel): string {
  const item = (on: boolean, attrs: string, art: string, name: string, aside = "", asideAttrs = "") =>
    `<button class="nav" ${attrs}${on ? ` aria-current="page"` : ""}>${art}<span>${esc(name)}</span>${aside ? `<span class="aside"${asideAttrs}>${aside}</span>` : ""}</button>`;
  const others = (m.others ?? []).map((o) => item(m.view === "other" && m.other?.device.id === o.id, `data-action="open-other" data-id="${esc(o.id)}"`, NAV[o.kind], fullName(o)));
  const own = [m.keyboard ? item(m.view === "keyboard", `data-action="open-keyboard"`, NAV.keyboard, m.keyboard.name) : "",
    m.mouse ? item(m.view === "mouse", `data-action="open-mouse"`, NAV.mouse, m.mouse.name, m.mouse.battery ? batteryAside(m.mouse.battery) : "", " data-battery-aside") : ""];
  const gear = (m.gear ?? []).map((g) => item(m.view === "sound" && m.sound?.gear.id === g.id, `data-action="open-sound" data-id="${esc(g.id)}"`, gearIcon(g), gearName(g), ...gearAside(g, m)));
  const cams = (m.cameras ?? []).map((c) => item(m.view === "camera" && m.camera?.camera.id === c.id, `data-action="open-camera" data-id="${esc(c.id)}"`, NAV.camera, c.name));
  const pads = (m.pads ?? []).map((p) => item(m.view === "pad" && m.pad?.controller.id === p.id, `data-action="open-pad" data-id="${esc(p.id)}"`, NAV.pad, padName(p)));
  const decks = (m.decks ?? []).map((d) => item(m.view === "deck" && m.deck?.deck.id === d.id, `data-action="open-deck" data-id="${esc(d.id)}"`, NAV.deck, d.name));
  const devices = [...own, ...others, ...gear, ...decks, ...cams, ...pads].join("");
  return `<nav class="rail" id="rail" aria-label="Peripheral Hub"><span class="brand">Peripheral Hub</span>
${item(m.view === "home", `data-action="home"`, NAV.home, "Your setup")}
${devices ? `<span class="rail-head">Devices</span>${devices}` : ""}
<span class="rail-end">${item(m.view === "settings", `data-action="settings"`, NAV.settings, "Settings", m.newVersion ? "Update" : "")}</span></nav>`;
}

const padName = (c: Controller) => `${c.brand} ${c.name}`.trim();
const gearName = (g: SoundGear) => `${g.brand} ${g.name}`.trim();
const gearIcon = (g: SoundGear) => NAV[g.kind === "mic" || g.kind === "headset" || g.kind === "interface" ? g.kind : "speakers"];
/** The headset's battery in the menu; changed in place by the live reading. */
export const headsetAside = (b: { percent: number; charging: boolean }) => `${b.charging ? BOLT : ""}${b.percent}%`;
const gearAside = (g: SoundGear, m: HubModel): [string, string] => { const b = m.headsets?.(g.id)?.battery; return b ? [headsetAside(b), " data-headset-aside"] : g.mics[0]?.muted && g.kind === "mic" ? ["Muted", ""] : ["", ""]; };
/** What matters about it at a glance. */
function gearFacts(g: SoundGear, m: HubModel): string {
  const mic = g.mics[0], out = g.outs[0], now = m.headsets?.(g.id), parts: string[] = [];
  if (now && !now.on) return "Switched off";
  if (now?.battery) parts.push(batteryText(now.battery));
  if (g.kind === "mic" && mic) parts.push(mic.muted ? "Muted" : `Level ${Math.round(mic.volume * 100)}%`);
  else if (out && g.kind !== "pc") parts.push(out.muted ? "Muted" : `Volume ${Math.round(out.volume * 100)}%`);
  else if (g.kind === "pc") parts.push(`${g.mics.length + g.outs.length} sockets and outputs`);
  return parts.join("<i class=\"dot\"></i>");
}

function settings(m: HubModel): string {
  const photo = (id: string) => m.photos?.[id] ?? null;
  const rows: LookRow[] = [...(m.keyboard ? [{ id: "keyboard", name: m.keyboard.name, photo: photo("keyboard") }] : []), ...(m.mouse ? [{ id: "mouse", name: m.mouse.name, photo: photo("mouse") }] : []),
    ...(m.others ?? []).map((o) => ({ id: o.id, name: fullName(o), photo: photo(o.id) }))];
  return `${top("Settings")}${settingsScreen(m.app ?? null, m.look ?? DEFAULT_LOOK, rows, esc(m.version ?? ""), m.update ?? null, m.newVersion ?? null, m.backup ?? null)}`;
}

function home(m: HubModel): string {
  const kb = m.keyboard;
  const mouse = m.mouse;
  const update = kb?.status && kb.latestFirmware
    && firmwareStatus(kb.status.firmwareVersion, kb.latestFirmware.firmware) === "update-available";
  // Wooting and G-Wolves have screens of their own; a device of any other brand lies on the desk just the same.
  const all = m.others ?? [], first = (kind: "keyboard" | "mouse") => all.find((o) => o.kind === kind);
  const otherKb = kb ? undefined : first("keyboard"), otherMouse = mouse ? undefined : first("mouse");
  const tile = (slot: "keyboard" | "mouse", device: { name: string; loading?: boolean; error?: string | null } | null, art: string, extra = "", other?: AnyDevice) => {
    const open = other ? `data-action="open-other" data-id="${esc(other.id)}"` : `data-action="open-${slot}"`;
    return device
      ? `<div class="tile" data-tile="${slot}"><button class="open" ${open} aria-label="Open ${esc(device.name)}"></button><span class="stage3d"><span class="device ${slot}">${art}</span></span><span class="plate"><span class="name">${esc(device.name)}</span>${extra}${device.error && !device.loading ? `<span class="warn">${esc(device.error)}</span>` : ""}</span></div>`
      : `<div class="tile empty" data-tile="${slot}"><span class="stage3d">${art}</span><span class="plate"><span class="name">${m.scanning ? "Looking…" : "Not detected"}</span></span></div>`;
  };
  const onDesk = (o: AnyDevice | undefined) => o ? { name: fullName(o) } : null;
  const facts = (rows: (readonly [string, string] | null)[]) => { const shown = rows.filter((r) => r !== null); return shown.length ? `<dl class="facts">${shown.map(([k, v]) => `<div class="fact"><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>` : ""; };
  const d = kb?.data, profile = d && d.activeProfile !== null ? d.profileNames[d.activeProfile] ?? `Profile ${d.activeProfile + 1}` : null;
  const kbFacts = !d ? "" : facts([profile ? ["Profile", esc(profile)] : null, d.baseActuationMm !== null ? ["Actuation", `${d.baseActuationMm.toFixed(1)} mm`] : null,
    d.baseRapidEnabled === null ? null : ["Rapid Trigger", d.baseRapidEnabled ? "On" : "Off"], d.tachyon === null ? null : ["Tachyon", d.tachyon ? "On" : "Off"]]);
  // While a device is being read, its facts already take their room, so nothing below jumps when they arrive.
  const reading = (rows: [string, string][]) => `<span class="reading"><span class="small">Reading its settings…</span><span class="room" aria-hidden="true">${facts(rows).replaceAll('class="fact"', 'class="blank"').replace(" data-battery", "")}</span></span>`;
  const kbReading = kb?.loading && !d ? reading([["Profile", "Profile 1"], ["Actuation", "0.2 mm"], ["Rapid Trigger", "Off"], ["Tachyon", "Off"]]) : "";
  const st = mouse?.state;
  const msFacts = facts([st ? ["DPI", String(st.stages[st.activeStage]?.x ?? "?")] : null, st?.pollingHz ? ["Polling", `${st.pollingHz} Hz`] : null, mouse?.battery ? ["Battery", batteryMeter(mouse.battery)] : null]);
  const msReading = mouse?.loading && !st ? reading([["DPI", "1600"], ["Polling", "8000 Hz"], ["Battery", batteryMeter({ percent: 100, charging: false })]]) : "";
  const others = all.filter((o) => o !== otherKb && o !== otherMouse), photo = (id: string) => m.photos?.[id] ?? null;
  const otherArt = (o: AnyDevice) => { const p = photo(o.id); return p ? thumb(p) : `<span class="thumb-photo">${OTHER_ICON[o.kind]}</span>`; };
  const plain = (action: string, id: string, art: string, name: string, what: string) => `<button class="other gear" data-action="${action}" data-id="${esc(id)}">${art}<span><b>${esc(name)}</b><span class="small">${what}</span></span></button>`;
  return `${top("Your setup", { home: true, extra: m.webhid ? `<button data-action="rescan">Rescan devices</button>` : "" })}
${m.webhid ? "" : `<p class="warn">The hub can't reach USB devices from here. Close this window and start Peripheral Hub.exe.</p>`}
<div class="tiles desk">
${otherKb ? tile("keyboard", onDesk(otherKb), keyboardArt(photo(otherKb.id)), "", otherKb) : tile("keyboard", kb, keyboardArt(kb ? photo("keyboard") : null), kbReading + kbFacts + (update ? `<span class="badge">Firmware update available</span>` : ""))}
${otherMouse ? tile("mouse", onDesk(otherMouse), mouseStill(photo(otherMouse.id)), "", otherMouse) : tile("mouse", mouse, mouseStill(mouse ? photo("mouse") : null), msReading || msFacts)}
</div>
${others.length || m.gear?.length || m.decks?.length || m.cameras?.length || m.pads?.length ? `<section class="others"><h2>Also plugged in</h2><div class="other-list">${(m.gear ?? []).map((g) => `<button class="other gear" data-action="open-sound" data-id="${esc(g.id)}">${gearIcon(g)}<span><b>${esc(gearName(g))}</b><span class="small">${gearFacts(g, m)}</span></span></button>`).join("")}${(m.decks ?? []).map((d) => plain("open-deck", d.id, NAV.deck, d.name, d.state === "busy" ? "In use by another program" : !d.deck.on ? "Not used by the hub yet" : `${d.deck.pages.length} page${d.deck.pages.length === 1 ? "" : "s"}`)).join("")}${(m.cameras ?? []).map((c) => plain("open-camera", c.id, NAV.camera, c.name, "Camera")).join("")}${(m.pads ?? []).map((p) => plain("open-pad", p.id, NAV.pad, padName(p), "Controller")).join("")}${others.map((o) => `<button class="other" data-action="open-other" data-id="${esc(o.id)}">${otherArt(o)}<span><b>${esc(fullName(o))}</b><span class="small">${o.kind === "mouse" ? "Mouse" : "Keyboard"}</span></span></button>`).join("")}</div></section>` : ""}
${(kb ?? otherKb) && (mouse ?? otherMouse) ? "" : `<p class="hint">The hub finds keyboards, mice, microphones, headsets, Stream Decks, cameras and controllers of any brand and detects them automatically when you plug one in.</p>`}`;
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
    const id = `data-id="${esc(c.id)}"`;
    switch (c.kind) {
      case "steps": return stepped("generic", c.label, c.values, c.value, c.unit, id);
      case "slider": return slider("generic", c.label, { min: c.min, max: c.max, step: c.step, value: c.value, unit: c.unit, extra: id });
      case "toggle": return toggle("generic", c.label, c.value, id);
      case "choice": return select("generic", c.label, c.options, c.value, id + (c.locked ? " disabled" : ""));
      case "color": return `<label class="pick"><span>${esc(c.label)}</span> <input type="color" data-edit="generic" ${id} value="${esc(c.value)}"></label>`;
    }
  };
  const inGroup = (g: string | undefined) => (o.controls ?? []).filter((c) => c.group === g).map(control).join("");
  const groups = o.loading || o.error ? [] : [...new Set((o.controls ?? []).map((c) => c.group))].filter((g) => g !== undefined);
  const locked = (g: string) => (o.controls ?? []).some((c) => c.group === g && c.kind === "choice" && c.locked);
  const settings = o.loading ? `<p class="hint">Reading the ${o.device.kind}…</p>`
    : o.error ? `<p class="warn">${esc(o.error)}</p><p>You can still test it below.</p>`
    : o.controls === null ? `<p>The hub recognises this ${o.device.kind} but can't change its settings: no open driver exists for this model yet. Use its own program or website for that. You can still test it below.</p>`
    : o.controls.length === 0 ? `<p>The driver for this ${o.device.kind} can read it but offers no settings to change here.</p>`
    : inGroup(undefined);
  const pic = m.photos?.[o.device.id] ?? null;
  return `${top(name, { photo: pic })}
<div class="ms-layout" data-hue="other"><section class="hue-sky" data-group="Settings">
<h2>Settings</h2>${o.facts.length ? `<p class="facts">${o.facts.map((f) => `<span class="fact sky">${esc(f)}</span>`).join("")}</p>` : ""}${o.note ? `<p class="hint">${esc(o.note)}</p>` : ""}
${settings}${o.controls?.length ? `<p class="hint">These settings go through a driver from the open-source OpenMouse project. The hub reads the device again after each change and tells you when it did not keep a value.</p>` : ""}</section>
${groups.map((g) => `<section class="${g === "Lighting" ? "hue-mint" : "hue-lilac"}" data-group="${esc(g)}"><h2>${esc(g)}</h2>${inGroup(g)}${locked(g) ? `<p class="hint">Your only left click is locked, so the mouse always stays usable.</p>` : ""}</section>`).join("")}
<section class="hue-teal"><h2>Test</h2>${o.device.kind === "mouse" ? `<div class="test-row">${MOUSE_3D}${mouseTester(!!m.mouseUi?.tracking)}</div>` : KEY_TESTER}</section></div>`;
}

/** Who made it: small, in the corner of every screen, in the theme's color. */
const BY = `<a class="by" href="https://x.com/kkaprei" target="_blank" rel="noreferrer" title="kaprei on X (Twitter)" aria-label="kaprei on X (Twitter)"><i aria-hidden="true"></i></a>`;
/** The way back, on every page but the first. */
const BACK = `<button class="back" data-action="home" aria-label="Back to your setup" title="Back to your setup"><svg class="ico" viewBox="0 0 28 28" aria-hidden="true"><path d="M23 14H6M12.5 7L5.5 14l7 7"/></svg></button>`;
function top(title: string, { extra = "", photo, home = false }: { extra?: string; photo?: PhotoView | null; home?: boolean } = {}): string {
  return `<header>${home ? "" : BACK}${photo ? thumb(photo) : ""}<h1>${esc(title)}</h1>${extra}${BY}</header>`;
}

function keyboardSection(m: HubModel): string {
  const kb = m.keyboard!;
  if (kb.loading) return `${top(kb.name)}<p class="hint">Reading the keyboard…</p>`;
  if (!kb.configurable || !kb.status) {
    return `${top(kb.name)}<p class="warn">${esc(kb.error ?? "The hub recognised this keyboard, but it can't change this board's settings yet.")}</p>`;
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
  return `${top(kb.name, { extra: firmware, photo: m.photos?.keyboard })}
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

function mouseSection(m: HubModel): string {
  const mouse = m.mouse!, ui = m.mouseUi ?? DEFAULT_MOUSE_UI;
  if (mouse.loading) return `${top(mouse.name)}<p class="hint">Reading the mouse…</p>`;
  if (!mouse.configurable || !mouse.state) {
    return `${top(mouse.name)}<p class="warn">${esc(mouse.error ?? "The hub recognised this mouse, but it can't change this mouse's settings yet.")}</p>`;
  }
  const s = mouse.state;
  const leftCount = s.bindings.filter((b) => b === "left").length;
  const rates = Object.keys(POLLING_RAW).map(Number).sort((a, b) => a - b);
  const stages = s.stages.map((st, i) => {
    const split = st.x !== st.y || ui.split.includes(i);
    const dpi = (edit: string, axis: string, value: number) => slider(edit, `Stage ${i + 1} DPI${axis}`, { hideLabel: !axis, dpiScale: true, min: 50, max: DPI_MAX, step: 50, value, unit: "DPI", extra: `data-stage="${i}"${split ? ` data-split="1"` : ""}`, numberMin: DPI_MIN, numberStep: 1 });
    return `<li class="stage${i === s.activeStage ? " active" : ""}"><div class="stage-head">
<label class="stage-pick"><input type="radio" name="active" data-edit="activeStage" value="${i}"${i === s.activeStage ? " checked" : ""}> Stage ${i + 1}</label>
<button class="chip" data-axis data-action="${st.x !== st.y ? "dpi-join" : "dpi-split"}" data-stage="${i}" aria-pressed="${!split}" title="X and Y use the same DPI">Axis Sync</button></div>
${dpi("dpi", split ? ", side to side (X)" : "", st.x)}${split ? dpi("dpiY", ", up and down (Y)", st.y) : ""}
<div class="chips">${DPI_PRESETS.map((d) => `<button class="chip" data-action="dpi-preset" data-stage="${i}" data-value="${d}" aria-pressed="${d === st.x && d === st.y}">${d}</button>`).join("")}</div></li>`;
  }).join("");
  const level = DEBOUNCE_LEVELS.findIndex(([p, r]) => p === s.debounce.press && r === s.debounce.release);
  const diy = ui.diy ?? level < 0;
  return `${top(mouse.name)}
<div class="ms-layout"><aside class="ms-stage">${mouseArt(m.photos?.mouse ?? null, /lycan/i.test(mouse.name))}${m.photos?.mouse && (m.photos.mouse.own || !m.photos.mouse.cutout || !/lycan/i.test(mouse.name)) ? PART_LIGHTS : ""}
${colorPicker("mouse", m.photos?.mouse)}
<div class="battery-section">${batteryMeter(mouse.battery) || `<p class="small">Battery level not available.</p>`}</div>${mouseTester(!!ui.tracking)}</aside>
<div class="ms-main">
<section class="hue-rose"><h2>DPI</h2><ul class="stages">${stages}</ul>
<div class="chips">${s.stageCount < MAX_STAGES ? `<button data-action="stage-add">Add a stage</button>` : ""}${s.stageCount > 1 ? `<button data-action="stage-remove">Remove the last stage</button>` : ""}</div></section>
<section class="hue-sky"><h2>Polling rate</h2>${stepped("polling", "Report rate", rates, s.pollingHz, " Hz")}
<p class="hint">Higher rates use more battery and more of the processor.</p></section>
<section class="hue-lilac"><h2>Buttons</h2>
${BUTTON_SLOTS.map((b, i) => bindingRow(b, s.bindings[i], s.bindings[i] === "left" && leftCount <= 1, ui)).join("")}
${toggle("spdtLeft", "Left button SPDT", s.spdt.left)}
${toggle("spdtRight", "Right button SPDT", s.spdt.right)}</section>
<section class="hue-amber"><h2>Click debounce</h2>
${diy ? slider("debouncePress", "After a press", { min: 0, max: DEBOUNCE_PRESS_MAX, step: 1, value: s.debounce.press, unit: "ms" }) + slider("debounceRelease", "After a release", { min: 0, max: DEBOUNCE_RELEASE_MAX, step: 1, value: s.debounce.release, unit: "ms" })
    : stepped("clickDebounce", "Level", DEBOUNCE_LEVELS.map((_, i) => i + 1), level < 0 ? null : level + 1, "", "", "custom")}
${toggle("diy", "DIY", diy)}
<p class="hint">${diy ? "Sets the exact times. 0 ms can make one click count as two." : "Ignores the tiny bounces of a switch. 1 is the fastest. Go higher if one click counts as two."}</p></section>
<section class="hue-teal"><h2>Sensor</h2>
${stepped("lod", "Lift-off distance", LOD_LEVELS_MM, s.lodMm, " mm")}
${slider("angle", "Sensor angle", { min: -30, max: 30, step: 1, value: s.angle, unit: "°" })}
${slider("sensorPos", "Sensor center position", { min: -100, max: 101, step: 1, value: s.sensorPos })}
${toggle("competitive", "Competitive mode", s.competitive)}</section>
<details class="more hue-lilac"><summary>More settings</summary>
${toggle("motionSync", "Motion Sync (sensor readings in step with the reports)", s.motionSync)}
${toggle("angleSnap", "Angle snapping (straightens your lines)", s.angleSnap)}
${slider("wheelDebounce", "Wheel debounce", { min: 0, max: WHEEL_DEBOUNCE_MAX, step: 1, value: s.wheelDebounce, unit: "ms" })}</details>
<section class="hue-mint"><h2>Power and range</h2>
${slider("sleep", "Sleep after", { min: 30, max: 600, step: 10, value: s.sleepSeconds, unit: "s" })}
${toggle("longRange", "Long distance mode", s.longRange)}</section></div></div>`;
}

export function render(m: HubModel): string {
  const body = m.view === "settings" ? settings(m) : m.view === "keyboard" && m.keyboard ? keyboardSection(m)
    : m.view === "mouse" && m.mouse ? mouseSection(m)
    : m.view === "other" && m.other ? otherSection(m)
    : m.view === "sound" && m.sound ? `${top(gearName(m.sound.gear))}${soundScreen(m.sound)}`
    : m.view === "camera" && m.camera ? `${top(m.camera.camera.name)}${cameraScreen(m.camera)}`
    : m.view === "deck" && m.deck ? `${top(m.deck.deck.name)}${deckScreen(m.deck)}`
    : m.view === "pad" && m.pad ? `${top(padName(m.pad.controller))}${padScreen(m.pad)}`
    : home(m);
  return `<div class="hub"><div class="frame">${rail(m)}${burger(m)}<div class="scrim" data-action="rail" aria-hidden="true"></div><main class="screen${m.fade ? " fade" : ""}" data-view="${m.view}">${body}</main></div></div>${m.message ? `<p class="toast${m.message.kind === "error" ? " bad" : ""}" role="${m.message.kind === "error" ? "alert" : "status"}">${esc(m.message.text)}</p>` : ""}`;
}
