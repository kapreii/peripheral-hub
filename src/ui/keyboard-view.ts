import { wootingJitActivationLabel, wootingSocdModeLabel, wootingDksChangeLabel, wootingRgbEffectFields } from "@openmouse/keyboard-protocol/wooting";
import { WOOTING_60HE_LAYOUT, type KeyCap } from "../drivers/wooting/layout.ts";
import { KEY_CATEGORY_LABEL, WOOTING_KEYS, WOOTING_NO_KEY, type KeyCategory } from "../drivers/wooting/keycodes.ts";
import { MAX_PROFILES, PROFILE_NAME_MAX, TACHYON_BRIGHTNESS, type GlobalSettings, type RunningNow } from "../drivers/wooting/ops.ts";
import { QUICK_SELECTIONS, rgb565ToHex } from "./keyboard-actions.ts";
import { esc, select, slider as sliderOf, toggle } from "./parts.ts";

export type KbTab = "actuation" | "rapid" | "remap" | "advanced" | "rgb" | "profiles" | "gamepad";
export type AkcKind = "rappySnappy" | "socd" | "dks" | "modTap" | "toggleKey";
export interface RtKey { enabled: boolean; sensitivityMm: number | null; continuous: boolean; /** Its own sensitivity for letting go. */ releaseMm?: number | null }
export interface AkcEntry {
  kind: AkcKind;
  key: number;
  layer: number;
  secondaryKey: number | null;
  socdMode: number | null;
  inputBoth: boolean | null;
}

/** Everything read from the keyboard for the section. */
export interface KeyboardData {
  baseActuationMm: number | null;
  /** Per-key actuation overrides, by matrix index. */
  actuation: Record<number, number>;
  /** Per-key Rapid Trigger, by matrix index. */
  rapid: Record<number, RtKey>;
  baseRapidEnabled: boolean | null;
  baseRapidSensitivityMm: number | null;
  /** Main + Fn layers as matrix rows; null when they could not be read and verified. */
  layers: (number[][] | null)[] | null;
  layerNote: string | null;
  akc: AkcEntry[] | null;
  /** `color` is the one most keys use, "#rrggbb". */
  rgb: { brightness: number | null; effect: string | null; color?: string | null } | null;
  profileNames: readonly (string | null)[];
  activeProfile: number | null;
  /** The firmware can add and delete profiles. */
  canAddProfiles?: boolean;
  /** Tachyon mode for the active profile; null when it could not be read. */
  tachyon: boolean | null;
  /** "#rrggbb" of every key, by matrix index. */
  colors?: Record<number, string> | null;
  /** The effect layer as stored, for its options. */
  effectLayer?: Record<string, number | boolean> | null;
  tickRate?: 0 | 1 | 2 | null;
  global?: GlobalSettings | null;
  /** What the keyboard is doing right now, when that isn't what the profile holds. */
  running?: RunningNow | null;
}

/** What the user has chosen on screen. */
export interface KeyboardUi {
  tab: KbTab;
  selection: number[];
  layer: number;
  /** Code picked from the palette for click-to-assign (keyboard-only alternative to dragging). */
  picked: number | null;
  akcKind: AkcKind | null;
  /** "Restore main layer" was pressed once and waits for a yes. */
  confirmRestore?: boolean;
  /** Profile slot that "copy to" waits for a yes on. */
  confirmCopy?: number | null;
  /** Name of the chosen backup file's profile, waiting for a yes. */
  confirmImport?: string | null;
  /** Profiles kept in the hub, newest first; missing outside the desktop program. */
  saved?: readonly { id: string; name: string; savedAt: number }[];
  /** The saved one of the same name, waiting for "replace" or "keep both"; one waiting to be loaded; one to be deleted. */
  confirmSave?: string | null;
  confirmLoad?: string | null;
  confirmForget?: string | null;
  /** The form for a new profile is open. */
  newProfile?: boolean;
  /** The name typed there so far. */
  newName?: string;
  /** "Delete this profile" was pressed once and waits for a yes. */
  confirmDelete?: boolean;
  /** Tachyon's brightness limit was lifted for now, or waits for a yes. */
  lightUnlocked?: boolean;
  confirmLight?: boolean;
  /** The tab was just opened: play its entrance once. */
  enter?: boolean;
}

const mm = (v: number | null | undefined) => (v === null || v === undefined ? "" : v.toFixed(2));

const PRETTY: Record<string, string> = {
  Underscore: "- _", Plus: "= +", OpenBracket: "[ {", CloseBracket: "] }", Backslash: "\\ |", Colon: "; :",
  Quote: "' \"", Tilde: "` ~", Comma: ", <", Dot: ". >", Slash: "/ ?", Escape: "Esc", "Left Windows": "L-Win",
  "Right Windows": "R-Win", "Left Ctrl": "L-Ctrl", "Right Ctrl": "R-Ctrl", "Left Shift": "L-Shift", "Right Shift": "R-Shift",
  "Left Alt": "L-Alt", "Right Alt": "R-Alt", CapsLock: "Caps", Backspace: "Backspace", Space: "Space",
};
const NAME_BY_CODE = new Map<number, string>(WOOTING_KEYS.map(([name, code]) => [code, PRETTY[name] ?? name]));
export function codeLabel(code: number): string {
  return code === WOOTING_NO_KEY ? "—" : NAME_BY_CODE.get(code) ?? `#${code}`;
}

/** Short labels so long names fit on a keycap; the full name stays in the tooltip. */
const SHORT: Record<string, string> = {
  "Previous Track": "Prev", "Next Track": "Next", "Play / Pause": "Play", "Volume Mute": "Mute", "Volume Down": "Vol −",
  "Volume Up": "Vol +", "Browser & Home": "Browser", "Display Brightness Down": "Disp −", "Display Brightness Up": "Disp +",
  "Brightness Up": "Light +", "Brightness Down": "Light −", "Mission Control": "Mission", "Non-Conversion": "NonConv",
  "Right Arrow": "→", "Left Arrow": "←", "Down Arrow": "↓", "Up Arrow": "↑", Printscreen: "PrtSc", ScrollLock: "ScrLk",
  KeypadNumLock: "NumLk", KeypadDivide: "Num /", KeypadMultiply: "Num *", KeypadMinus: "Num −", KeypadPlus: "Num +",
  KeypadEnter: "Num ⏎", KeypadAt: "Num @", PageUp: "PgUp", PageDown: "PgDn", "Power Down": "Power", Conversion: "Conv",
};
const NAME_FULL = new Map<number, string>(WOOTING_KEYS.map(([name, code]) => [code, name]));
function shortLabel(code: number): string {
  const full = NAME_FULL.get(code);
  if (full && SHORT[full]) return SHORT[full];
  if (full && /^Keypad\d$/.test(full)) return `Num ${full.slice(-1)}`;
  return codeLabel(code);
}
const AKC_SHORT: Record<AkcKind, string> = { rappySnappy: "RS", socd: "SOCD", dks: "DKS", modTap: "MT", toggleKey: "TGL" };

const ALL_KEYS = WOOTING_60HE_LAYOUT.flat();
const keyLabel = (matrix: number | null) => ALL_KEYS.find((k) => k.matrix === matrix)?.label ?? (matrix === null ? "?" : `#${matrix}`);

/** Drawn like the thing each tab changes; they move on hover (styles.css). */
const icon = (inner: string) => `<svg class="ico" viewBox="0 0 28 28" aria-hidden="true">${inner}</svg>`;
const TABS: [KbTab, string, string][] = [
  ["actuation", "Actuation Point", icon('<path d="M4 20h20"/><rect class="mv-press" x="8" y="5" width="12" height="9" rx="2.5"/>')],
  ["rapid", "Rapid Trigger", icon('<path class="mv-up" d="M9 21V8m-4 4 4-4 4 4"/><path class="mv-down" d="M19 7v13m-4-4 4 4 4-4"/>')],
  ["remap", "Remap", icon('<rect class="mv-right" x="3" y="4" width="11" height="9" rx="2.5"/><rect class="mv-left" x="14" y="15" width="11" height="9" rx="2.5"/>')],
  ["advanced", "Advanced Keys", icon('<rect class="mv-press" x="3" y="9" width="10" height="10" rx="2.5"/><rect class="mv-press late" x="15" y="9" width="10" height="10" rx="2.5"/>')],
  ["rgb", "RGB Settings", icon('<circle class="mv-spin c1" cx="10" cy="11" r="6"/><circle class="mv-spin c2" cx="18" cy="11" r="6"/><circle class="mv-spin c3" cx="14" cy="18" r="6"/>')],
  ["profiles", "Profiles", icon('<rect class="mv-right" x="4" y="4" width="14" height="14" rx="3"/><rect class="solid" x="10" y="10" width="14" height="14" rx="3"/>')],
  ["gamepad", "Gamepad", icon('<rect x="3" y="8" width="22" height="13" rx="6.5"/><path d="M9 12v5M6.5 14.5h5"/><circle class="mv-press" cx="19" cy="14.5" r="1.5"/>')],
];
const AKC_TYPES: [AkcKind, string, string][] = [
  ["rappySnappy", "Rappy Snappy", "Watches 2 keys and activates whichever is pressed down further."],
  ["socd", "Snappy Tappy (SOCD)", "Watches 2 keys and activates them according to the priority you choose."],
  ["dks", "Dynamic Keystroke (DKS)", "Up to 4 actions on one key, triggered at 4 points of the press."],
  ["modTap", "Mod Tap", "One action when you tap the key, another when you hold it."],
  ["toggleKey", "Toggle Key", "Tap to lock an action on or off; hold for the key's normal behaviour."],
];
const AKC_NAME = Object.fromEntries(AKC_TYPES.map(([k, n]) => [k, n])) as Record<AkcKind, string>;
const CATEGORY_ORDER: KeyCategory[] = [0, 1, 2, 6, 8, 7];

function boundCode(data: KeyboardData, layer: number, k: KeyCap): number | null {
  const rows = data.layers?.[layer];
  if (!rows) return null;
  return rows[k.matrix >> 5]?.[k.matrix & 31] ?? WOOTING_NO_KEY;
}

/** What Rapid Trigger does on a key: its own setting, else the all-keys default. */
function rapidOf(data: KeyboardData, matrix: number): RtKey {
  return data.rapid[matrix] ?? { enabled: data.baseRapidEnabled === true, sensitivityMm: data.baseRapidSensitivityMm, continuous: false };
}

function keyBadge(data: KeyboardData, ui: KeyboardUi, k: KeyCap): string {
  switch (ui.tab) {
    case "actuation":
      return `<span class="badge-v">${mm(data.actuation[k.matrix] ?? data.baseActuationMm)}</span>`;
    case "rapid": {
      const rt = rapidOf(data, k.matrix);
      return rt.enabled ? `<span class="badge-v">${mm(rt.sensitivityMm)}</span>` : "";
    }
    case "remap": {
      const code = boundCode(data, ui.layer, k);
      // Main layer: show a second line only when the key was changed. Fn layers: only where something is bound.
      if (code === null || (ui.layer === 0 ? code === k.defaultCode : code === WOOTING_NO_KEY)) return "";
      return `<span class="bound" title="${esc(NAME_FULL.get(code) ?? codeLabel(code))}">${esc(shortLabel(code))}</span>`;
    }
    case "advanced": {
      const item = data.akc?.find((a) => a.key === k.matrix || a.secondaryKey === k.matrix);
      return item ? `<span class="badge-v">${AKC_SHORT[item.kind]}</span>` : "";
    }
    default:
      return "";
  }
}

/** Tabs whose settings apply to the selected keys. */
export const SELECTING_TABS: ReadonlySet<KbTab> = new Set(["actuation", "rapid", "advanced", "rgb"]);

function keyboard(data: KeyboardData, ui: KeyboardUi): string {
  const remapping = ui.tab === "remap" && data.layers !== null;
  const rgb = ui.tab === "rgb";
  const rows = WOOTING_60HE_LAYOUT.map((row) => `<div class="kb-row">${row.map((k) => {
    const code = ui.tab === "remap" ? boundCode(data, ui.layer, k) : null;
    const remapped = code !== null && (ui.layer === 0 ? code !== k.defaultCode : code !== WOOTING_NO_KEY);
    const cls = `key${remapped ? " remapped" : ""}`;
    const selected = SELECTING_TABS.has(ui.tab) && ui.selection.includes(k.matrix);
    const drop = remapping ? ` data-drop="remap"` : "";
    const depth = Math.round(((data.actuation[k.matrix] ?? data.baseActuationMm ?? 0) / 4) * 1000) / 1000;
    const color = rgb && data.colors?.[k.matrix] ? `;--c:${data.colors[k.matrix]};--col:${k.matrix & 31}` : "";
    return `<button class="${cls}" style="--w:${k.width};--a:${depth}${color}" data-action="key" data-matrix="${k.matrix}" data-live="${k.matrix}" aria-pressed="${selected}"${drop}>`
      + `<i class="fill"></i><span class="cap">${esc(k.label)}</span>${keyBadge(data, ui, k)}</button>`;
  }).join("")}</div>`).join("");
  return `<div class="kb" role="group" aria-label="Keyboard" data-tab="${ui.tab}"${rgb && data.colors ? ` data-effect="${esc(data.rgb?.effect ?? "")}"` : ""}>${rows}</div>`;
}

const slider = (edit: string, label: string, min: number, max: number, step: number, value: number | null, unit: string, extra?: string) =>
  sliderOf(edit, label, { min, max, step, value, unit, extra });
const selectionTools = `<div class="chips"><button class="chip" data-action="select-all">Select all keys</button>${QUICK_SELECTIONS.map((g) => `<button class="chip" data-action="select-group" data-group="${g.id}">${g.label}</button>`).join("")}<button class="chip" data-action="clear-selection">Clear selection</button></div>
<p class="hint">Click keys to select them, or drag across keys to select several at once.</p>`;
const mixed = (values: readonly unknown[]) => new Set(values).size > 1
  ? `<p class="hint">These keys have different values now; the controls show the first one's. Changing a control sets all of them.</p>` : "";
/** Starting points: how far down the key registers. */
const ACTUATION_PRESETS: [number, string][] = [[0.1, "Instant"], [0.5, "Fast"], [1.2, "Balanced"], [2, "Typing"], [4, "Bottom only"]];

/**
 * The spring from y 238 (seat) up to 140 (where the magnet rests on it), in five turns. Each turn has a half in front
 * and one behind. Pushing it down closes the gaps between the turns; the wire keeps its thickness (vector-effect).
 */
const SPRING = (() => {
  const turns = 5, high = 98 / turns, y = (i: number) => Math.round((238 - i * high) * 10) / 10;
  const front = Array.from({ length: turns }, (_, i) => `M67 ${y(i)}L113 ${y(i + 0.5)}`).join(""), back = Array.from({ length: turns }, (_, i) => `M113 ${y(i + 0.5)}L67 ${y(i + 1)}`).join("");
  return `<g class="sw-spring"><path class="behind" d="${back}"/><path class="gap" d="${front}"/><path class="wire" d="${front}"/></g>`;
})();

/** The switch cut open: it follows the key that is being pressed. 0-4 mm is 80 drawing units (live/painter.ts moves it). */
function livePanel(data: KeyboardData, ui: KeyboardUi): string {
  const a = ((ui.selection.length ? data.actuation[ui.selection[0]] : null) ?? data.baseActuationMm ?? 0) / 4;
  const ticks = Array.from({ length: 9 }, (_, i) => `<path d="M${i % 2 ? 182 : 176} ${44 + i * 10}h${i % 2 ? 6 : 12}"/>${i % 2 ? "" : `<text x="194" y="${49 + i * 10}">${i / 2}</text>`}`).join("");
  return `<aside class="live" data-live-panel style="--a:${Math.round(a * 1000) / 1000}"><h2>Live travel</h2>
<p class="live-now"><b data-live-name>Press a key</b><span><output data-live-mm>0.00</output> mm</span></p>
<p class="live-state" data-live-state>Push it down slowly and let it back up.</p>
<svg class="switch3d" viewBox="0 0 220 262" aria-hidden="true">
<g class="sw-ruler">${ticks}</g>
<rect class="sw-pcb" x="14" y="246" width="152" height="12" rx="3"/><rect class="sw-sensor" x="74" y="240" width="32" height="8" rx="2"/>
<path class="sw-back" d="M34 132h112v108H34z"/>
${SPRING}
<g class="sw-move"><rect class="sw-stem" x="76" y="42" width="28" height="98" rx="4"/><rect class="sw-magnet" x="76" y="124" width="28" height="16" rx="3"/>
<path class="sw-cap" d="M44 8h92c5 0 8 2 9 7l7 23c1 4-1 6-5 6H33c-4 0-6-2-5-6l7-23c1-5 4-7 9-7z"/><path class="sw-cap-top" d="M50 11h80c4 0 6 2 7 5l3 12H40l3-12c1-3 3-5 7-5z"/><path class="sw-pointer" d="M152 44l14-6v12z"/></g>
<path class="sw-front" d="M34 126h36v14h40v-14h36v106c0 5-3 8-8 8H42c-5 0-8-3-8-8z"/>
<g class="sw-line"><path d="M22 44h150"/><text x="20" y="38">actuates here</text></g></svg>
<canvas data-live-trace width="520" height="150" aria-hidden="true"></canvas>
<p class="hint" data-live-source></p></aside>`;
}

const needKeys = `<p class="hint">Select one or more keys on the keyboard above.</p>`;

function actuationPanel(data: KeyboardData, ui: KeyboardUi): string {
  const n = ui.selection.length;
  const first = n ? data.actuation[ui.selection[0]] ?? data.baseActuationMm : null;
  return `<h2>Actuation point</h2>${selectionTools}
${n ? `<p>Changing actuation for <b>${n} key${n === 1 ? "" : "s"}</b>. Lower means the key registers sooner.</p>${mixed(ui.selection.map((k) => data.actuation[k] ?? data.baseActuationMm))}
${slider("keyActuation", "Selected keys", 0.1, 4, 0.1, first, "mm")}
<div class="chips">${ACTUATION_PRESETS.map(([v, name]) => `<button class="chip" data-action="actuation-preset" data-mm="${v}" aria-pressed="${v === first}">${name} <small>${v} mm</small></button>`).join("")}</div>
<button data-action="reset-actuation">Reset selected keys to the default</button>` : needKeys}
<h3>Default for every key</h3>${slider("actuation", "Default actuation", 0.1, 4, 0.1, data.baseActuationMm, "mm")}
${data.tachyon === null ? "" : `<h3>Performance</h3>${toggle("tachyon", "Tachyon mode", data.tachyon)}
<p class="hint">Tachyon mode lowers input latency. While it is on, the light is limited to ${TACHYON_LIGHT} % and the keyboard keeps RGB effects off.</p>`}`;
}

function rapidPanel(data: KeyboardData, ui: KeyboardUi): string {
  const n = ui.selection.length;
  const rt = n ? rapidOf(data, ui.selection[0]) : null;
  return `<h2>Rapid Trigger</h2>${selectionTools}
${n ? `<p>Rapid Trigger for <b>${n} key${n === 1 ? "" : "s"}</b>: the key re-activates as soon as it starts moving back down.</p>${mixed(ui.selection.map((k) => JSON.stringify(rapidOf(data, k))))}
${toggle("keyRtEnabled", "Enable Rapid Trigger", !!rt?.enabled)}
${slider("keyRtSensitivity", rt?.releaseMm ? "Press sensitivity" : "Sensitivity", 0.1, 4, 0.05, rt?.sensitivityMm ?? 0.3, "mm")}
${toggle("keyRtSplit", "Different sensitivity for letting go", !!rt?.releaseMm)}
${rt?.releaseMm ? slider("keyRtRelease", "Release sensitivity", 0.1, 4, 0.05, rt.releaseMm, "mm") : ""}
${toggle("keyRtContinuous", "Continuous Rapid Trigger (ends only when the key is fully released)", !!rt?.continuous)}
<button data-action="reset-rapid">Remove Rapid Trigger from selected keys</button>` : needKeys}
<h3>Default for every key</h3>${toggle("rtEnabled", "Rapid Trigger on all keys", !!data.baseRapidEnabled)}
${slider("rtSensitivity", "Default sensitivity", 0.1, 4, 0.1, data.baseRapidSensitivityMm, "mm")}`;
}

function keyChip(code: number, label: string, picked: number | null): string {
  return `<button class="keychip" draggable="true" data-action="pick-code" data-code="${code}" aria-pressed="${code === picked}">${esc(label)}</button>`;
}

function remapPanel(data: KeyboardData, ui: KeyboardUi): string {
  const layers = ["Main layer", "Fn layer 1", "Fn layer 2", "Fn layer 3"]
    .map((name, i) => `<button class="chip" data-action="kb-layer" data-layer="${i}" aria-pressed="${i === ui.layer}">${name}</button>`).join("");
  const groups = CATEGORY_ORDER.map((cat) => {
    const chips = WOOTING_KEYS.filter(([, , c]) => c === cat).map(([name, code]) => keyChip(code, PRETTY[name] ?? name, ui.picked)).join("");
    return `<h3>${KEY_CATEGORY_LABEL[cat]}</h3><div class="chips">${chips}</div>`;
  }).join("");
  const status = data.layers === null
    ? `<p class="warn">${esc(data.layerNote ?? "The key layers could not be read.")} Remapping is turned off so nothing unverified is written.</p>`
    : `<p>Drag a key from the list onto the keyboard. Or click a key in the list, then click the key to change. Right-click a key to put back its original key.${ui.picked !== null ? ` Picked: <b>${esc(codeLabel(ui.picked))}</b>` : ""}</p>`;
  return `<h2>Remap</h2><div class="chips">${layers}</div>${status}
${ui.confirmRestore
    ? `<div class="chips" role="alert"><b>Put every main-layer key back to default? Your remaps on this layer will be lost.</b>
<button data-action="remap-restore">Yes, restore</button><button data-action="remap-restore-cancel">Cancel</button></div>`
    : `<div class="chips"><button data-action="remap-restore-ask">Restore main layer to default</button></div>`}
<div class="palette"><div class="chips">${keyChip(WOOTING_NO_KEY, "Disable key", ui.picked)}</div>${groups}</div>`;
}

function keySelect(field: string, label: string, allowNone: boolean): string {
  const groups = CATEGORY_ORDER.map((cat) => `<optgroup label="${KEY_CATEGORY_LABEL[cat]}">${WOOTING_KEYS.filter(([, , c]) => c === cat)
    .map(([name, code]) => `<option value="${code}">${esc(PRETTY[name] ?? name)}</option>`).join("")}</optgroup>`).join("");
  return `<label>${esc(label)} <select data-akc-field="${field}">${allowNone ? `<option value="${WOOTING_NO_KEY}">— none —</option>` : ""}${groups}</select></label>`;
}

function akcForm(kind: AkcKind, ui: KeyboardUi): string {
  const sel = ui.selection.map((m) => keyLabel(m)).join(", ") || "none";
  const twoKeys = `<p>Select 2 keys on the keyboard: the first is the primary key. Selected: <b>${esc(sel)}</b></p>`;
  const oneKey = `<p>Select 1 key on the keyboard. Selected: <b>${esc(sel)}</b></p>`;
  let fields = "";
  switch (kind) {
    case "rappySnappy":
    case "socd": {
      const modes = [4, 2, 3, 1, 0].map((m) => `<option value="${m}">${esc(wootingSocdModeLabel(m))}</option>`).join("");
      fields = `${twoKeys}<label>Priority <select data-akc-field="socdMode">${modes}</select></label>`;
      if (kind === "rappySnappy") break;
      fields += `
<label class="toggle"><input type="checkbox" class="switch" data-akc-field="inputBoth"> Send both keys when both are fully pressed</label>`;
      break;
    }
    case "modTap": {
      const jit = [0, 1, 2, 3].map((v) => `<option value="${v}">${esc(wootingJitActivationLabel(v))}</option>`).join("");
      fields = `${oneKey}${keySelect("tapKey", "Tap", false)}${keySelect("holdKey", "Hold", false)}
<label>Hold after <input type="number" data-akc-field="holdMs" min="10" max="1000" step="10" value="200"> ms</label>
<label>Just-in-time behaviour <select data-akc-field="jit">${jit}</select></label>`;
      break;
    }
    case "toggleKey":
      fields = `${oneKey}${keySelect("keybind", "Key to toggle", false)}`;
      break;
    case "dks": {
      const points = ["Start of press", "Bottom out", "Release from bottom", "Fully released"];
      const rows = [0, 1, 2, 3].map((b) => `<div class="dks-row">${keySelect(`dksKey${b}`, `Binding ${b + 1}`, true)}${points.map((p, pi) =>
        `<label>${esc(p)} <select data-akc-field="dksPoint${b}_${pi}">${[0, 1, 2, 3].map((c) => `<option value="${c}">${c === 0 ? "Hold (no change)" : esc(wootingDksChangeLabel(c))}</option>`).join("")}</select></label>`).join("")}</div>`).join("");
      fields = `${oneKey}${rows}<label>Bottom-out point <input type="number" data-akc-field="dksDepth" min="0.1" max="4" step="0.1" placeholder="Default"> mm</label>`;
      break;
    }
  }
  return `<div class="akc-form" data-akc-form="${kind}"><h3>${esc(AKC_NAME[kind])}</h3>${fields}
<button class="primary" data-action="akc-save">Save to keyboard</button> <button data-action="akc-cancel">Cancel</button></div>`;
}

function advancedPanel(data: KeyboardData, ui: KeyboardUi): string {
  const items = data.akc === null
    ? `<p class="warn">Advanced keys could not be read from the keyboard.</p>`
    : data.akc.length === 0 ? `<p class="hint">No advanced keys yet.</p>`
    : `<ul class="akc-list">${data.akc.map((a, i) => `<li data-akc-item="${i}"><b>${esc(AKC_NAME[a.kind])}</b> on ${esc(keyLabel(a.key))}`
      + `${a.secondaryKey !== null ? ` + ${esc(keyLabel(a.secondaryKey))}` : ""}${a.kind === "socd" && a.socdMode !== null ? ` · ${esc(wootingSocdModeLabel(a.socdMode))}` : ""}`
      + ` <button class="chip" data-action="akc-remove" data-index="${i}">Remove</button></li>`).join("")}</ul>`;
  const types = AKC_TYPES.map(([k, name, desc]) =>
    `<button class="akc-type" data-action="akc-kind" data-kind="${k}" aria-pressed="${ui.akcKind === k}"><b>${esc(name)}</b><span>${esc(desc)}</span></button>`).join("");
  return `<h2>Advanced keys</h2><h3>Active advanced keys</h3>${items}<h3>Add an advanced key</h3>${selectionTools}<div class="akc-types">${types}</div>
${ui.akcKind ? akcForm(ui.akcKind, ui) : ""}
${data.tickRate === null || data.tickRate === undefined ? "" : `<h3>Timing</h3>${select("tickRate", "Send Dynamic Keystroke and Mod Tap actions", [["0", "As fast as possible"], ["1", "60 times a second"], ["2", "30 times a second"]], String(data.tickRate))}
<p class="hint">Some games only look at the keyboard once per frame and miss very short presses. Slow this down if they do.</p>`}`;
}

const RGB_EFFECTS: [string, string][] = [
  ["static", "Static"], ["wave", "Wave"], ["breath", "Breathing"], ["cycle", "Color cycle"], ["scan", "Scan"],
  ["keyRipple", "Key ripple"], ["keyTrail", "Key trail"], ["analogTouch", "Analog touch"], ["analogJelly", "Analog jelly"],
  ["analogBomb", "Analog bomb"], ["analogMixing", "Analog mixing"], ["rapidTrigger", "Rapid Trigger"], ["snake", "Snake"],
  ["heatmap", "Heatmap"], ["noise", "Noise"], ["spiral", "Spiral"],
];

/** Colors that stay apart from each other on a keyboard LED. */
const SWATCHES: [string, string][] = [
  ["#ff2020", "Red"], ["#ff7a00", "Orange"], ["#ffd000", "Yellow"], ["#30e030", "Green"], ["#00e0c0", "Teal"], ["#20a0ff", "Sky blue"],
  ["#2040ff", "Blue"], ["#9040ff", "Purple"], ["#ff30b0", "Pink"], ["#ffffff", "White"], ["#000000", "Off"],
];
/** Stored numbers whose meaning is not known; the hub leaves them as they are. */
const HIDDEN_OPTIONS = new Set(["flags"]);

function effectOptions(data: KeyboardData): string {
  const effect = data.rgb?.effect, layer = data.effectLayer;
  if (!effect || effect === "static" || !layer) return "";
  const fields = wootingRgbEffectFields(effect as never) as readonly { key: string; label: string; kind: string; options?: Record<string, string> }[];
  return fields.filter((f) => !HIDDEN_OPTIONS.has(f.key) && layer[f.key] !== undefined).map((f) => {
    const v = layer[f.key], key = `data-key="${f.key}"`;
    if (f.kind === "boolean") return toggle("effectOption", f.label, v === true, key);
    if (f.kind === "enum") return select("effectOption", f.label, Object.entries(f.options ?? {}), String(v), key);
    if (f.kind === "color") return `<label class="pick"><span>${esc(f.label)}</span> <input type="color" data-edit="effectOption" ${key} value="${rgb565ToHex(Number(v))}"></label>`;
    return slider("effectOption", f.label, /brightness|size/i.test(f.key) ? 0 : 1, 255, 1, Number(v), "", key);
  }).join("");
}

/** Highest brightness during Tachyon, in percent. */
export const TACHYON_LIGHT = Math.round((TACHYON_BRIGHTNESS / 255) * 100);

/** The highest brightness the slider offers now. A light that is already brighter keeps its place on the slider. */
export const lightLimit = (data: KeyboardData, ui: KeyboardUi) =>
  data.tachyon && !ui.lightUnlocked && (data.rgb?.brightness ?? 0) <= TACHYON_LIGHT ? TACHYON_LIGHT : 100;

function lightLimitNote(limit: number, ui: KeyboardUi): string {
  if (limit === 100) return "";
  if (ui.confirmLight) return `<div class="ask" role="alert"><b>Allow more than ${TACHYON_LIGHT} %?</b>
<p>Tachyon mode and a bright light together need more power. With a long or thin cable, keys may then press themselves or the keyboard may drop out. Wooting's own cable, plugged straight into the PC, is fine.</p>
<div class="chips"><button class="primary" data-action="light-unlock">Allow it</button><button data-action="light-unlock-cancel">Cancel</button></div></div>`;
  return `<p class="hint">Tachyon mode limits the light to ${TACHYON_LIGHT} %, as Wootility does.</p><div class="chips"><button class="chip" data-action="light-unlock-ask">Allow a brighter light</button></div>`;
}

function rgbPanel(data: KeyboardData, ui: KeyboardUi): string {
  if (!data.rgb) return `<h2>RGB</h2><p class="warn">RGB settings could not be read from the keyboard.</p>`;
  const n = ui.selection.length, options = data.tachyon ? "" : effectOptions(data), limit = lightLimit(data, ui);
  const current = n ? data.colors?.[ui.selection[0]] ?? data.rgb.color : data.rgb.color;
  const swatches = `<div class="swatches">${SWATCHES.map(([hex, name]) => `<button class="swatch" data-action="paint" data-color="${hex}" style="--c:${hex}" title="${name}" aria-label="${name}"></button>`).join("")}
<label class="swatch custom" title="Any color"><input type="color" data-edit="${n ? "keyColor" : "rgbColor"}" value="${esc(current ?? "#ffffff")}" aria-label="Any color"></label></div>`;
  return `<h2>RGB settings</h2>${data.tachyon ? `<p class="warn">Tachyon mode is on, so the keyboard keeps its effects off. Turn it off on the Actuation Point tab to see them.</p>` : ""}
<h3>Paint</h3><p>${n ? `Pick a color for the <b>${n} selected key${n === 1 ? "" : "s"}</b>.` : "Select keys to paint only those, or pick a color now for the whole keyboard."}</p>${swatches}${selectionTools}
<h3>Light</h3>${data.rgb.brightness === 0 ? `<div class="ask" role="status"><b>The lights are off: brightness is 0 %.</b><div class="chips"><button class="primary" data-action="lights-on">Turn the lights on</button></div></div>` : ""}
${slider("rgbBrightness", "Global brightness", 0, limit, 1, data.rgb.brightness, "%")}${lightLimitNote(limit, ui)}
${select("rgbEffect", "Effect", RGB_EFFECTS, data.rgb.effect ?? "static", data.tachyon ? "disabled" : "")}
${options ? `<div class="options">${options}</div>` : ""}`;
}

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
/** Profiles in the hub itself: more than the keyboard can hold, and no files to look after. */
function savedProfiles(now: string, ui: KeyboardUi, room: boolean, yesNo: (question: string, yes: string, cancel: string) => string): string {
  if (!ui.saved) return "";
  const same = ui.saved.find((p) => p.id === ui.confirmSave);
  const button = same ? yesNo(`The hub already has a "${esc(same.name)}".`, `<button class="primary" data-action="profile-save-over" data-id="${esc(same.id)}">Replace it</button><button data-action="profile-save-new">Keep both</button>`, "profile-ask-cancel")
    : `<div class="chips"><button class="primary" data-action="profile-save">Save this profile</button></div>`;
  const rows = ui.saved.map((p) => `<li><span><b>${esc(p.name)}</b><span class="small">${DAY.format(p.savedAt)}</span></span>${
    ui.confirmLoad === p.id ? yesNo(`Replace everything in "${esc(now)}" with "${esc(p.name)}"?`, `<button class="primary" data-action="saved-load" data-id="${esc(p.id)}">Yes, load it</button>`, "profile-ask-cancel")
    : ui.confirmForget === p.id ? yesNo(`Delete "${esc(p.name)}" from the hub?`, `<button class="primary" data-action="saved-delete" data-id="${esc(p.id)}">Yes, delete it</button>`, "profile-ask-cancel")
    : `<span class="chips"><button class="chip" data-action="saved-load-ask" data-id="${esc(p.id)}">Load</button>${room ? `<button class="chip" data-action="saved-add" data-id="${esc(p.id)}">Add as a new profile</button>` : ""}<button class="chip" data-action="saved-file" data-id="${esc(p.id)}">Save as a file</button><button class="chip" data-action="saved-delete-ask" data-id="${esc(p.id)}">Delete</button></span>`}</li>`).join("");
  return `<h3>Saved in the hub</h3><p>Keeps everything in this profile, as many as you like. The keyboard itself holds ${MAX_PROFILES}.</p>${button}${rows ? `<ul class="saved-list">${rows}</ul>` : ""}`;
}

function profilesPanel(data: KeyboardData, ui: KeyboardUi): string {
  const name = (i: number) => data.profileNames[i] ?? `Profile ${i + 1}`;
  const chips = data.profileNames.map((_, i) =>
    `<button class="slot" data-action="profile" data-slot="${i}" aria-pressed="${i === data.activeProfile}">${esc(name(i))}</button>`).join("");
  const now = data.activeProfile, g = data.global, count = data.profileNames.length;
  const yesNo = (question: string, yes: string, cancel: string) => `<div class="ask" role="alert"><b>${question}</b><div class="chips">${yes}<button data-action="${cancel}">Cancel</button></div></div>`;
  const tools = now === null ? "" : `<h3>${esc(name(now))}</h3>
<div class="rename"><label class="pick"><span>Name</span> <input type="text" data-profile-name maxlength="${PROFILE_NAME_MAX}" value="${esc(name(now))}"></label><button data-action="profile-rename">Rename</button></div>
${typeof ui.confirmCopy === "number"
    ? yesNo(`Replace everything in "${esc(name(ui.confirmCopy))}" with a copy of "${esc(name(now))}"?`, `<button class="primary" data-action="profile-copy" data-slot="${ui.confirmCopy}">Yes, replace it</button>`, "profile-ask-cancel")
    : count < 2 ? "" : `<div class="chips"><span class="label">Copy this profile to</span>${data.profileNames.map((_, i) => i === now ? "" : `<button class="chip" data-action="profile-copy-ask" data-slot="${i}">${esc(name(i))}</button>`).join("")}</div>`}
${!data.canAddProfiles || count < 2 ? "" : ui.confirmDelete
    ? yesNo(`Delete "${esc(name(now))}"? Its settings are gone for good, unless you saved a backup file.`, `<button class="primary" data-action="profile-delete" data-slot="${now}">Yes, delete it</button>`, "profile-ask-cancel")
    : `<div class="chips"><button data-action="profile-delete-ask">Delete this profile</button></div>`}
${savedProfiles(name(now), ui, !!data.canAddProfiles && count < MAX_PROFILES, yesNo)}
<h3>As a file</h3><p>For another PC, or to share. It holds actuation, Rapid Trigger, remaps, advanced keys, colors and gamepad settings.</p>
${ui.confirmImport ? yesNo(`Replace everything in "${esc(name(now))}" with "${esc(ui.confirmImport)}" from the file?`, `<button class="primary" data-action="profile-import-yes">Yes, replace it</button>`, "profile-ask-cancel")
    : `<div class="chips"><button data-action="profile-export">Save as a file</button><button data-action="profile-import">Open a file</button></div>`}`;
  const board = !g ? "" : `<h3>Whole keyboard, every profile</h3>
${g.dimMinutes === null ? "" : slider("dimMinutes", "Dim the lights after", 1, 120, 1, g.dimMinutes, "min")}
${g.offMinutes === null ? "" : slider("offMinutes", "Turn the lights off after", 1, 120, 1, g.offMinutes, "min")}
${toggle("debounceFilter", "Debounce filter", g.debounceFilter)}${toggle("invertNumLock", "Invert Num Lock", g.invertNumLock)}`;
  const intro = !data.canAddProfiles ? `The keyboard stores ${count} profiles. Press the one to use.`
    : `${count} of ${MAX_PROFILES} places on the keyboard are used.${count > 1 ? " Press the profile to use." : ""}`;
  const add = !data.canAddProfiles ? "" : count >= MAX_PROFILES ? `<p class="hint">All ${MAX_PROFILES} places are used. Delete a profile to make room for another.</p>`
    : !ui.newProfile ? `<div class="chips"><button data-action="profile-new">New profile</button></div>`
      : `<div class="ask new-profile"><b>New profile</b><div class="rename"><label class="pick"><span>Name</span> <input type="text" data-new-profile maxlength="${PROFILE_NAME_MAX}" value="${esc(ui.newName ?? `Profile ${count + 1}`)}"></label></div>
<p>A copy has every setting of "${esc(now === null ? "" : name(now))}". A clean one starts with normal keys, 1.5 mm actuation, white light and no extras; only your Fn layers and gamepad settings come along.</p>
<div class="chips"><button class="primary" data-action="profile-create" data-start="copy">Copy "${esc(now === null ? "" : name(now))}"</button><button data-action="profile-create" data-start="clean">Start clean</button><button data-action="profile-new-cancel">Cancel</button></div></div>`;
  return `<h2>Profiles</h2><p>${intro}</p><div class="slots">${chips}</div>${add}${tools}${board}`;
}

const GAMEPAD = `<h2>Gamepad</h2><p class="warn">Gamepad settings are not available yet.</p>
<p>Wootility keeps gamepad settings in a separate profile system (controller type, analog curves, joystick shape, button mapping), and its format has not been decoded. The one captured switch also restarts the keyboard. Until it is decoded and checked on hardware, the hub shows nothing here rather than risk a bad write. Use Wootility for gamepad setup.</p>`;

export const DEFAULT_KEYBOARD_UI: KeyboardUi = { tab: "actuation", selection: [], layer: 0, picked: null, akcKind: null };

const DIAGNOSTICS = `<details class="diag"><summary>Diagnostics</summary>
<p class="hint">If something doesn't save, copy this and send it along: it lists what the hub sent to your keyboard and mouse and what came back. It never includes what you type or your keyboard's serial number.</p>
<button data-action="copy-diag">Copy diagnostics</button><textarea readonly rows="10" aria-label="Diagnostics log"></textarea></details>`;

function notRunning(r: RunningNow): string {
  const what = [r.tachyon === null ? "" : `Tachyon mode ${r.tachyon ? "on" : "off"}`, r.brightness === null ? "" : `the lights at ${r.brightness} %`].filter(Boolean).join(" and ") || "other actuation or Rapid Trigger settings";
  return `<div class="ask" role="status"><b>Your keyboard isn't using everything saved in this profile.</b>
<p>Right now it runs with ${what}.</p>
<div class="chips"><button class="primary" data-action="use-saved">Use the saved settings</button><button data-action="keep-running">Keep it as it is now</button></div></div>`;
}

export function renderKeyboardSection(data: KeyboardData, ui: KeyboardUi): string {
  const tabs = TABS.map(([id, name, ico]) =>
    `<button class="tab" role="tab" data-action="kb-tab" data-tab="${id}" aria-selected="${id === ui.tab}">${ico}<span>${name}</span></button>`).join("");
  const panel = {
    actuation: () => actuationPanel(data, ui), rapid: () => rapidPanel(data, ui), remap: () => remapPanel(data, ui),
    advanced: () => advancedPanel(data, ui), rgb: () => rgbPanel(data, ui), profiles: () => profilesPanel(data, ui), gamepad: () => GAMEPAD,
  }[ui.tab]();
  const live = ui.tab === "actuation" || ui.tab === "rapid" ? livePanel(data, ui) : "";
  return `<div class="kb-layout" data-hue="${ui.tab}"><nav class="kb-tabs" role="tablist">${tabs}</nav>
<div class="kb-main">${data.running ? notRunning(data.running) : ""}${keyboard(data, ui)}<div class="under${live ? " with-live" : ""}${ui.enter ? " enter" : ""}"><section class="panel">${panel}</section>${live}</div>${DIAGNOSTICS}</div></div>`;
}
