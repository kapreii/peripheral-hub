// The screen of a microphone, a headset, an audio interface or the PC's own sound.
import type { SoundDevice } from "../../electron/sound/windows-sound.ts";
import { formatName, type SoundFormat } from "../../electron/sound/formats.ts";
import type { SoundEnd, SoundSettings } from "../../electron/app-settings.ts";
import type { EngineState } from "../engine.ts";
import type { SoundGear } from "../gear/catalog.ts";
import { type CloudAlphaState } from "../drivers/hyperx/cloud-alpha.ts";
import { BANDS, PRESETS, RANGES, type Filters } from "../sound/chain.ts";
import { esc, select, slider, toggle } from "./parts.ts";

export type HeadsetView = { state: "reading" } | { state: "off" } | { state: "error"; error: string } | { state: "on"; now: CloudAlphaState };
export interface TestView { state: "idle" | "recording" | "working" | "playing"; left: number; withFilters: boolean; error: string | null }
export interface SoundView {
  gear: SoundGear;
  /** What each device can do, once it was asked. */ formats: Record<string, SoundFormat[]>;
  /** Settings a headset keeps itself; null: the hub knows no way to them. */ headset: HeadsetView | null;
  /** The microphone whose level is shown, by its id. */ listening: string | null;
  filters: SoundSettings & { state: EngineState | null };
  /** Places the filtered voice can go to. */ cables: SoundDevice[];
  test: TestView;
}

const percent = (v: number) => Math.round(v * 100);
const db = (d: SoundDevice) => (d.volume <= 0 ? "silent" : `${d.db > 0 ? "+" : ""}${(Math.round(d.db * 10) / 10).toFixed(1)} dB`);
const sameEnd = (a: SoundEnd | null, b: SoundDevice) => !!a && a.part === b.part && a.device === b.device;
/** Marks where a level bar goes; src/gear/sound-screen.ts moves it without drawing the page again. */
const meter = (id: string) => `<div class="meter" data-meter="${esc(id)}" role="img" aria-label="Level"><i></i><b></b></div>`;

function basics(d: SoundDevice, v: SoundView): string {
  const x = `data-id="${esc(d.id)}"`, mic = d.flow === "in", formats = v.formats[d.id], now = d.format ? `${d.format.rate}/${d.format.bits}` : "";
  const list: SoundFormat[] = formats ?? (d.format ? [d.format] : []), all = d.format && !list.some((f) => `${f.rate}/${f.bits}` === now) ? [d.format, ...list] : list;
  const used = d.isDefault && d.isDefaultForCalls ? `Windows uses this ${mic ? "microphone" : "output"} for everything.` : d.isDefault ? "Windows uses it, except for calls." : d.isDefaultForCalls ? "Windows uses it for calls only." : "";
  return `${slider("snd-volume", mic ? "Recording level" : "Volume", { min: 0, max: 100, step: 1, value: percent(d.volume), unit: "%", extra: x })}
<p class="hint" data-db>${db(d)}${mic ? ". Aim for a voice that fills about two thirds of the bar below." : ""}</p>
${mic ? `<div class="meter-row">${v.listening === d.id ? `<button data-action="snd-listen" ${x} aria-pressed="true">Stop</button>` : `<button data-action="snd-listen" ${x}>Show live level</button>`}${meter(d.id)}</div>`
    : `<div class="chips"><span class="label">Test sound</span><button class="chip" data-action="snd-tone" ${x} data-side="left">Left</button><button class="chip" data-action="snd-tone" ${x} data-side="right">Right</button><button class="chip" data-action="snd-tone" ${x} data-side="both">Both</button></div>`}
${toggle("snd-muted", mic ? "Mute" : "Mute", d.muted, x)}
${d.channels.length === 2 ? `<details class="more-sound"><summary>Left and right</summary>${["Left", "Right"].map((n, i) => slider("snd-channel", n, { min: 0, max: 100, step: 1, value: percent(d.channels[i]), unit: "%", extra: `${x} data-channel="${i}"` })).join("")}</details>` : ""}
${all.length ? select("snd-format", mic ? "Recording quality" : "Playback quality", all.map((f) => [`${f.rate}/${f.bits}`, formatName(f)] as const), now, x) : ""}
${toggle("snd-enhancements", "Windows' own sound effects", d.enhancements ?? true, x)}
<div class="chips">${d.isDefault ? "" : `<button class="chip" data-action="snd-default" ${x}>Use for everything</button>`}${d.isDefaultForCalls ? "" : `<button class="chip" data-action="snd-calls" ${x}>Use for calls</button>`}</div>${used ? `<p class="hint">${used}</p>` : ""}`;
}

const OFF_AFTER = [0, 5, 10, 20, 30, 60, 90, 120];
function headset(h: HeadsetView): string {
  const body = h.state === "reading" ? `<p class="hint">Reading the headset…</p>` : h.state === "error" ? `<p class="warn">${esc(h.error)}</p><p><button data-action="snd-headset">Try again</button></p>`
    : h.state === "off" ? `<p>The headset is switched off or out of reach. Turn it on and its settings appear here.</p>` : on(h.now);
  return `<section data-headset><h2>Headset</h2>${body}</section>`;
}
function on(s: CloudAlphaState): string {
  const after = s.offAfterMin, minutes = after === null || OFF_AFTER.includes(after) ? OFF_AFTER : [...OFF_AFTER, after].sort((a, b) => a - b), bare = s.micAttached === false;
  // Left out: what this headset didn't tell, and how loud you hear yourself, whose scale nobody has worked out (docs/headsets.md).
  return `<p class="headset-battery">${batteryText(s.battery)}</p>
${bare ? `<p class="hint">Its microphone is not attached, so there is nothing to mute, or to hear of yourself.</p>` : s.muted === null ? "" : toggle("hs-muted", "Mute the headset's microphone", s.muted)}
${s.sidetone === null ? "" : toggle("hs-sidetone", "Hear yourself (sidetone)", s.sidetone)}
${after === null ? "" : select("hs-offAfterMin", "Turn itself off after", minutes.map((m) => [String(m), m === 0 ? "Never" : `${m} minutes`] as const), String(after))}
${s.voicePrompts === null ? "" : toggle("hs-voicePrompts", "Spoken messages, such as “battery low”", s.voicePrompts)}
<p class="hint">These are kept in the headset itself.</p>`;
}
/** The headset's battery; changed in place by the live reading. */
export const batteryText = (b: { percent: number; charging: boolean }) => `<span class="battery" data-headset-battery data-level="${b.percent < 20 ? "low" : b.percent < 50 ? "mid" : "high"}"${b.charging ? " data-charging" : ""}><span class="cell" aria-hidden="true"><i style="width:${b.percent}%"></i>${b.charging ? `<svg class="bolt" viewBox="0 0 12 16"><path d="M7.4.8L1.6 9h3.7l-.9 6.2L10.4 7H6.6z"/></svg>` : ""}</span><span class="battery-text">${b.percent}%${b.charging ? ", charging" : ""}</span></span>`;

const step = (name: keyof Filters, title: string, about: string, on: boolean, body = "") => `<div class="filter"${on ? " data-on" : ""}>${toggle("flt-on", title, on, `data-filter="${name}"`)}<p class="small">${about}</p>${on && body ? `<div class="filter-body">${body}</div>` : ""}</div>`;
const knob = (path: string, label: string, [min, max]: readonly [number, number], stepSize: number, value: number, unit: string, hideLabel = false) => slider("flt-set", label, { min, max, step: stepSize, value, unit, extra: `data-path="${path}"`, hideLabel });

function filters(mic: SoundDevice, v: SoundView): string {
  const s = v.filters, f = s.filters, mine = sameEnd(s.mic, mic), live = f.on && mine, target = v.cables.find((c) => sameEnd(s.out, c)), t = v.test, picked = PRESETS.find((p) => JSON.stringify({ ...p.filters, on: false }) === JSON.stringify({ ...f, on: false }));
  const say = !live ? "" : s.state?.state === "running" ? `<p class="hint" role="status">Running, also while the hub is in the tray.</p>` : s.state?.state === "waiting" ? `<p class="warn" role="alert">${esc(s.state.why)}</p>` : `<p class="hint">Starting…</p>`;
  const cable = v.cables.length
    ? `${select("flt-out", "Send the filtered voice to", [...(target ? [] : [["", "Choose…"] as const]), ...v.cables.map((c) => [c.id, `${c.part} (${c.device})`] as const)], target?.id ?? "")}
<p class="hint">Then pick the other end of that cable${/cable/i.test((target ?? v.cables[0]).device) ? ", <b>CABLE Output</b>," : ""} as the microphone in Discord, OBS or your game.</p>`
    : `<p>For other programs to hear the filtered voice, Windows needs a virtual cable: a small free driver that acts as a second microphone. The hub can't include one.</p><p><a class="button" href="https://vb-audio.com/Cable/" target="_blank" rel="noreferrer">Get VB-CABLE from its maker</a></p><p class="hint">Install it, restart Windows, and come back here. You can already try the filters below.</p>`;
  const test = `<h3>Hear the difference</h3>${t.error ? `<p class="warn" role="alert">${esc(t.error)}</p>` : ""}${t.state === "recording" ? `<p role="status"><b>Say something… ${t.left}</b></p>` : t.state === "working" ? `<p role="status">Filtering…</p>`
    : t.state === "playing" ? `<div class="chips"><button class="chip" data-action="flt-hear" data-with="" aria-pressed="${!t.withFilters}">Without filters</button><button class="chip" data-action="flt-hear" data-with="1" aria-pressed="${t.withFilters}">With filters</button><button data-action="flt-stop">Stop</button></div><p class="hint">Plays over and over. Changes below are heard right away.</p>`
    : `<p><button data-action="flt-test">Record 6 seconds and listen</button></p>`}`;
  return `<section class="wide" data-filters><h2>Voice filters</h2>
${toggle("flt-master", "Filters on", live, v.cables.length && target ? "" : " disabled")}${say}
${live ? `<div class="meter-row"><span class="label">In</span>${meter("filter-in")}</div><div class="meter-row"><span class="label">Out</span>${meter("filter-out")}</div>` : ""}
${cable}${test}
<h3>Start from</h3><div class="presets">${PRESETS.map((p) => `<button data-action="flt-preset" data-preset="${p.id}" aria-pressed="${picked?.id === p.id}"><b>${esc(p.name)}</b><span class="small">${esc(p.about)}</span></button>`).join("")}</div>
<div class="filters">
${step("noise", "Noise removal", "Takes away fans, keys and hum while you talk.", f.noise.on)}
${step("rumble", "Rumble filter", "Cuts everything too deep for a voice: desk bumps, traffic, power hum.", f.rumble.on, knob("rumble.hz", "Below", RANGES.rumble, 5, f.rumble.hz, "Hz"))}
${step("gate", "Noise gate", "Silent until you speak.", f.gate.on, knob("gate.threshold", "Opens above", RANGES.threshold, 1, f.gate.threshold, "dB") + knob("gate.release", "Closes after", RANGES.release, 10, f.gate.release, "ms"))}
${step("eq", "Equalizer", "Shapes the tone of your voice.", f.eq.on, BANDS.map((b, i) => knob(`eq.gains.${i}`, `${b.name}: ${b.about}`, RANGES.band, 0.5, f.eq.gains[i], "dB")).join(""))}
${step("deesser", "De-esser", "Softens sharp S sounds.", f.deesser.on, knob("deesser.amount", "Strength", RANGES.amount, 0.05, f.deesser.amount, ""))}
${step("compressor", "Compressor", "Makes loud and quiet words more alike.", f.compressor.on, knob("compressor.threshold", "Starts at", RANGES.compressor, 1, f.compressor.threshold, "dB") + knob("compressor.ratio", "Strength", RANGES.ratio, 0.5, f.compressor.ratio, ": 1") + knob("compressor.makeup", "Louder afterwards", RANGES.makeup, 0.5, f.compressor.makeup, "dB"))}
<div class="filter" data-on><span class="label">Final volume</span>${knob("gain", "Final volume", RANGES.gain, 0.5, f.gain, "dB", true)}<p class="small">A limiter at the end keeps shouting from distorting, whatever you set.</p></div>
</div></section>`;
}

/** Controls that are knobs and buttons on the device, which no program can reach. */
const ON_DEVICE: Record<string, string> = { Yeti: "The gain knob, the pattern knob, the mute button and the headphone volume on the Yeti itself work on their own. No program can read or turn them." };

export function soundScreen(v: SoundView): string {
  const g = v.gear, title = (d: SoundDevice) => (g.mics.length + g.outs.length > 2 ? `${esc(d.part)}${g.kind === "pc" ? `<span class="small"> ${esc(d.device)}</span>` : ""}` : d.flow === "in" ? "Microphone" : d.kind === "speakers" && g.kind !== "headset" && g.kind !== "mic" ? "Speakers" : "Headphones");
  const ends = [...g.mics, ...g.outs], note = ON_DEVICE[g.name];
  if (g.kind === "headset") ends.reverse();
  return `<div class="ms-layout sound">${v.headset ? headset(v.headset) : ""}${ends.map((d) => `<section data-end="${d.flow}"><h2>${title(d)}</h2>${basics(d, v)}</section>`).join("")}${g.kind !== "pc" && g.mics[0] ? filters(g.mics[0], v) : ""}</div>${note ? `<p class="hint">${note}</p>` : ""}`;
}
