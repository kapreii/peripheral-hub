// Building blocks shared by every screen.
import { DPI_POSITIONS, dpiToPosition } from "./scale.ts";

export const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function pct(value: number, min: number, max: number): string {
  const p = max > min ? ((value - min) / (max - min)) * 100 : 0;
  return `${Math.round(Math.min(100, Math.max(0, p)) * 10) / 10}%`;
}

export interface SliderOpts { min: number; max: number; step: number; value: number | null; unit?: string; extra?: string; numberMin?: number; numberStep?: number; hideLabel?: boolean; dpiScale?: boolean }

/** Devices store fractions of their own: a keyboard set to 0.2 mm answers 0.19921875. */
const shownValue = (v: number) => Math.round(v * 100) / 100;

/** A slider for speed plus an exact-number box; both carry data-edit and save on release. */
export function slider(edit: string, label: string, o: SliderOpts): string {
  const id = `p-${edit}${o.extra ? o.extra.replace(/data-|\W/g, "") : ""}`;
  const v = shownValue(o.value ?? o.min);
  const track = o.dpiScale
    ? { min: 0, max: DPI_POSITIONS, step: 1, value: Math.round(dpiToPosition(v)), attrs: ` data-scale="dpi" aria-valuetext="${v} DPI"` }
    : { min: o.min, max: o.max, step: o.step, value: v, attrs: "" };
  const extra = o.extra ? ` ${o.extra}` : "";
  return `<div class="control">${o.hideLabel ? "" : `<span class="label">${esc(label)}</span>`}<div class="slider-row">
<input type="range" data-edit="${edit}" data-pair="${id}"${extra}${track.attrs} min="${track.min}" max="${track.max}" step="${track.step}" value="${track.value}" style="--pct:${pct(track.value, track.min, track.max)}" aria-label="${esc(label)}">
<input type="number" data-edit="${edit}" data-pair="${id}"${extra} min="${o.numberMin ?? o.min}" max="${o.max}" step="${o.numberStep ?? o.step}" value="${o.value === null ? "" : v}" aria-label="${esc(label)} exact value">
<span class="unit">${esc(o.unit ?? "")}</span></div></div>`;
}

/** A slider that snaps to a fixed list of values (polling rates, lift-off levels). */
export function stepped(edit: string, label: string, values: readonly number[], current: number | null, unit: string, extra = "", unlisted = "unknown"): string {
  const id = `p-${edit}${extra.replace(/data-|\W/g, "")}`;
  const idx = Math.max(0, current === null ? 0 : values.indexOf(current));
  const ticks = values.map((v) => `<span>${v}</span>`).join("");
  return `<div class="control"><span class="label">${esc(label)}</span><div class="slider-row"><div class="stepper">
<input type="range" data-edit="${edit}" data-pair="${id}" ${extra} data-values="${values.join(",")}" data-unit="${esc(unit)}" min="0" max="${values.length - 1}" step="1" value="${idx}" style="--pct:${pct(idx, 0, values.length - 1)}" aria-label="${esc(label)}"><div class="ticks">${ticks}</div></div>
<output data-label="${id}" class="readout">${current === null ? unlisted : `${current}${esc(unit)}`}</output></div></div>`;
}

export function toggle(edit: string, label: string, on: boolean, extra = ""): string {
  return `<label class="toggle"><input type="checkbox" class="switch" data-edit="${edit}" ${extra}${on ? " checked" : ""}> <span>${esc(label)}</span></label>`;
}

export function select(edit: string, label: string, options: readonly (readonly [string, string])[], value: string, extra = ""): string {
  return `<label class="pick"><span>${esc(label)}</span> <select data-edit="${edit}" ${extra}>${options.map(([v, n]) => `<option value="${esc(v)}"${v === value ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></label>`;
}

/** Shape of a generic gaming mouse, seen from above. Each part lights up while it is used (live/painter.ts). */
export const MOUSE_3D = `<svg class="mouse3d" viewBox="0 0 200 320" aria-hidden="true">
<defs>
<linearGradient id="mBody" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6d6875"/><stop offset=".45" stop-color="#45414c"/><stop offset="1" stop-color="#2a272f"/></linearGradient>
<linearGradient id="mBtn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#75707e"/><stop offset="1" stop-color="#4c4754"/></linearGradient>
<radialGradient id="mShine" cx=".35" cy=".25" r=".6"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
</defs>
<ellipse class="m-shadow" cx="106" cy="296" rx="84" ry="18"/>
<path class="m-side" d="M100 14C46 14 18 52 20 116c1 34-6 60-6 96 0 62 36 98 86 98s86-36 86-98c0-36-7-62-6-96 2-64-26-102-80-102z"/>
<path fill="url(#mBody)" d="M100 6C46 6 18 44 20 108c1 34-6 60-6 96 0 62 36 98 86 98s86-36 86-98c0-36-7-62-6-96C182 44 154 6 100 6z"/>
<path data-part="left" class="m-btn" d="M95 10v128H22c-3-22-3-42 1-62C31 34 56 11 95 10z"/>
<path data-part="right" class="m-btn" d="M105 10v128h73c3-22 3-42-1-62-8-42-33-65-72-66z"/>
<rect class="m-slot" x="88" y="40" width="24" height="66" rx="12"/>
<g data-part="middle" class="m-wheel"><rect x="91" y="44" width="18" height="58" rx="9"/><path class="m-teeth" d="M93 50h14M93 58h14M93 66h14M93 74h14M93 82h14M93 90h14M93 98h14"/></g>
<rect data-part="forward" class="m-btn m-thumb" x="11" y="118" width="13" height="42" rx="6.5"/>
<rect data-part="back" class="m-btn m-thumb" x="8" y="166" width="13" height="42" rx="6.5"/>
<path fill="url(#mShine)" d="M100 6C46 6 18 44 20 108c1 34-6 60-6 96 0 62 36 98 86 98s86-36 86-98c0-36-7-62-6-96C182 44 154 6 100 6z" pointer-events="none"/>
</svg>`;

/** Click and report-rate tester; the numbers are filled in while the mouse moves (live/painter.ts). */
/** Clicks are counted by themselves; the report rate only while you ask for it, since it means looking at every single report. */
export const mouseTester = (tracking: boolean) => `<div class="tester-mouse" data-tester="mouse">
<dl class="numbers"><div><dt>Clicks</dt><dd><b data-clicks>0</b></dd></div>
<div><dt>Fastest double click</dt><dd><b data-gap>–</b> <span>ms</span></dd></div>
${tracking ? `<div><dt>Reports now</dt><dd><b data-rate>–</b> <span>per second</span></dd></div>
<div><dt>Highest so far</dt><dd><b data-rate-max>–</b> <span>per second</span></dd></div>` : ""}</dl>
<button class="track" data-action="track" aria-pressed="${tracking}">${tracking ? "Stop tracking" : "Track reports"}</button>
<p class="hint">${tracking ? "Move the mouse quickly in circles. Windows and the window itself can lower this number, so a reading under the set rate is normal." : "A gap under about 40 ms between two clicks you made as one means the switch is bouncing: raise the click debounce."}</p></div>`;

const COPY = `<button data-action="copy-diag">Copy diagnostics</button>`, LOG = `<textarea readonly rows="10" aria-label="Diagnostics log"></textarea>`;
const INSIDE = "It lists your devices, what the hub sent to them and what came back. It never includes what you type or your keyboard's serial number.";
/** What to send along when something doesn't work: folded away on a device's page, in plain sight in Settings. */
export const diagnostics = (inSettings = false) => inSettings
  ? `<div class="chips">${COPY}</div><p class="hint">${INSIDE}</p><details class="diag"><summary>See what is copied</summary>${LOG}</details>`
  : `<details class="diag"><summary>Diagnostics</summary>
<p class="hint">If something doesn't work, copy this and send it along. ${INSIDE}</p>
${COPY}${LOG}</details>`;
