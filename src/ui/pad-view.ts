// The screen of a game controller: every button and stick live, tests for the sticks, rumble, and what a DualSense adds.
import type { PadKind } from "../gear/controllers.ts";
import type { Drift, PadView, SenseView } from "../gear/pad-screen.ts";
import { batteryText } from "./sound-view.ts";
import { esc, select, slider } from "./parts.ts";

const ALL = ["View", "Menu", "Left stick, pressed", "Right stick, pressed", "Up", "Down", "Left", "Right", "Home"];
/** Names of the standard layout's 17 buttons: [0-3] on the right, [4-7] shoulders and triggers, then the rest. */
const NAMES: Record<PadKind, string[]> = {
  xbox: ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", ...ALL],
  playstation: ["Cross", "Circle", "Square", "Triangle", "L1", "R1", "L2", "R2", "Create", "Options", "L3", "R3", "Up", "Down", "Left", "Right", "PS", "Touchpad"],
  nintendo: ["B", "A", "Y", "X", "L", "R", "ZL", "ZR", "Minus", "Plus", ...ALL.slice(2)],
};
const FACE: Record<PadKind, string[]> = { xbox: ["A", "B", "X", "Y"], playstation: ["✕", "○", "□", "△"], nintendo: ["B", "A", "Y", "X"] };

/** A controller of no brand in particular; src/gear/pad-screen.ts lights its parts. */
function drawing(kind: PadKind, buttons: number): string {
  const n = NAMES[kind], b = (i: number, shape: string, text = "") => (i < buttons ? `<g class="pb" data-pad-button="${i}" role="img" aria-label="${n[i] ?? `Button ${i + 1}`}"><title>${n[i] ?? `Button ${i + 1}`}</title>${shape}${text}</g>` : "");
  const round = (i: number, x: number, y: number, r: number, t = "") => b(i, `<circle cx="${x}" cy="${y}" r="${r}"/>`, t && `<text x="${x}" y="${y + 6}">${t}</text>`);
  const trigger = (i: number, x: number) => b(i, `<rect x="${x}" y="14" width="84" height="26" rx="10"/><rect class="pull" x="${x}" y="14" width="84" height="26" rx="10"/>`, `<text x="${x + 42}" y="32">${n[i]}</text>`);
  // PlayStation's sticks sit side by side; the others put the left one above the cross.
  const low = kind === "playstation", ls = low ? [214, 236] : [140, 154], cross = low ? [140, 154] : [214, 236], rs = [346, 236], face = [420, 154], f = FACE[kind];
  const analog = (i: 0 | 1, [x, y]: number[]) => `<circle class="well" cx="${x}" cy="${y}" r="40"/><g class="stick" data-pad-stick="${i}">${b(10 + i, `<circle cx="${x}" cy="${y}" r="25"/>`)}</g>`;
  const arm = (i: number, dx: number, dy: number) => b(i, `<rect x="${cross[0] - 12 + dx * 25}" y="${cross[1] - 12 + dy * 25}" width="24" height="24" rx="5"/>`);
  return `<svg class="pad" data-pad viewBox="0 0 560 390" role="group" aria-label="Controller">
<path class="shell" d="M150 72h260c62 0 98 40 112 112l20 112c8 48-14 80-48 80-28 0-46-16-62-46l-18-34c-6-10-14-14-26-14H172c-12 0-20 4-26 14l-18 34c-16 30-34 46-62 46-34 0-56-32-48-80l20-112C52 112 88 72 150 72z"/>
${trigger(6, 98)}${trigger(7, 378)}
${b(4, `<rect x="98" y="46" width="100" height="20" rx="9"/>`, `<text x="148" y="61">${n[4]}</text>`)}${b(5, `<rect x="362" y="46" width="100" height="20" rx="9"/>`, `<text x="412" y="61">${n[5]}</text>`)}
${analog(0, ls)}${analog(1, rs)}${arm(12, 0, -1)}${arm(13, 0, 1)}${arm(14, -1, 0)}${arm(15, 1, 0)}
${round(0, face[0], face[1] + 34, 17, f[0])}${round(1, face[0] + 34, face[1], 17, f[1])}${round(2, face[0] - 34, face[1], 17, f[2])}${round(3, face[0], face[1] - 34, 17, f[3])}
${round(8, 236, 140, 11)}${round(9, 324, 140, 11)}${round(16, 280, 108, 15)}${b(17, `<rect x="244" y="160" width="72" height="34" rx="8"/>`)}</svg>`;
}
const plain = (p: NonNullable<PadView["pad"]>) => `<div class="pad-list" data-pad>${Array.from({ length: p.buttons }, (_, i) => `<span class="pk" data-pad-button="${i}">${i + 1}</span>`).join("")}</div>`;
const axes = (names: readonly string[]) => `<dl class="axes">${names.map((n, i) => `<div><dt>${n}</dt><dd data-axis="${i}">0.00</dd></div>`).join("")}</dl>`;

const share = (n: number) => `${Math.round(n * 1000) / 10} %`;
function drift(d: Drift): string {
  if (d === "moved") return "Was moved during the test. Try again without touching it.";
  if (d === "zero") return "Rests exactly in the middle. Fine, as far as Windows shows: for some controllers it hides small offsets.";
  return d < 0.05 ? `Rests ${share(d)} from the middle. Fine.` : d < 0.1 ? `Rests ${share(d)} from the middle. Games with a small dead zone may notice.` : `Rests ${share(d)} from the middle. That is stick drift: set the dead zone in your games above ${Math.ceil(d * 100) + 2} %.`;
}
const circle = (r: { average: number | null; turn: number }) => (r.average === null || r.turn < 0.9 ? "Was not turned all the way around." : `${r.average} % away from a perfect circle.${r.average <= 5 ? " Very round." : r.average <= 12 ? " Usual for a controller." : " Uneven: diagonals reach further or less far than straight up."}`);
const FEELS: [string, string][] = [["off", "Loose"], ["stiff", "Stiff"], ["gun", "Like a trigger"]];
function sense(s: SenseView): string {
  return `<section data-group="DualSense"><h2>DualSense</h2>${s.error ? `<p class="warn">${esc(s.error)}</p>` : `${s.battery ? `<p class="headset-battery" data-pad-battery>${batteryText(s.battery).replace(" data-headset-battery", "")}</p>` : ""}
<label class="pick"><span>Light</span> <input type="color" data-edit="pad-light" value="${esc(s.color)}"></label>
${select("pad-feel", "Triggers feel", FEELS, s.feel)}
<p class="hint">The controller forgets both when it is switched off, and games set their own. The triggers go loose again when you leave this screen.</p>`}</section>`;
}

export function padScreen(v: PadView): string {
  const p = v.pad;
  if (!p) return `<div class="ms-layout"><section class="wide"><h2>Press any button on it</h2><p>Windows shows a controller to a program only after a button was pressed while the program is in front.</p>${v.controller.vendorId === 0x045e ? "" : `<p class="hint">Nothing happens? Steam may be holding it. Close Steam or its controller settings and press again.</p>`}</section>${v.sense ? sense(v.sense) : ""}</div>`;
  const part = (id: string, name: string) => `<button data-action="pad-rumble" data-part="${id}">${name}</button>`, two = (attr: string, say: (s: "left" | "right") => string) => (["left", "right"] as const).map((s) => `<p data-${attr}="${s}"><b>${s === "left" ? "Left" : "Right"}:</b> ${say(s)}</p>`).join("");
  return `<div class="ms-layout"><section class="wide pad-live"><h2>Live</h2>${p.standard ? drawing(p.kind, p.buttons) : plain(p)}${axes(p.standard ? ["Left ↔", "Left ↕", "Right ↔", "Right ↕"] : Array.from({ length: p.axes }, (_, i) => `Axis ${i + 1}`))}
<p class="hint">A button keeps a ring once it was pressed, so you see which ones you tried. <button class="chip" data-action="pad-clear">Start over</button></p></section>
${p.standard ? `<section data-group="Sticks"><h2>Sticks</h2><h3>Do they drift?</h3>${v.measuring === "rest" ? `<p role="status"><b>Let go of both sticks…</b></p>` : `<p><button data-action="pad-rest">Measure at rest</button></p>`}${v.drift ? two("drift", (s) => drift(v.drift![s])) : ""}
<h3>Do they reach a full circle?</h3>${v.measuring === "turn" ? `<p role="status"><b>Turn both sticks slowly along the edge, two or three times.</b></p>` : ""}<p><button data-action="pad-turn">${v.measuring === "turn" ? "Done" : "Start turning"}</button></p>${v.round ? two("round", (s) => circle(v.round![s])) : ""}</section>` : ""}
${p.rumble.motors ? `<section data-group="Rumble"><h2>Rumble</h2>${slider("pad-power", "Strength", { min: 0, max: 100, step: 5, value: v.power, unit: "%", numberStep: 1 })}<div class="chips">${part("strong", "Strong motor")}${part("weak", "Light motor")}${part("all", "Both")}${p.rumble.triggers ? part("left", "Left trigger") + part("right", "Right trigger") : ""}</div></section>` : ""}
${v.sense ? sense(v.sense) : ""}
<section><h2>Changing buttons</h2><p>Windows has no common way to swap buttons, so the hub can't. Steam can for every controller (Settings, Controller), and Xbox, PlayStation and 8BitDo controllers have a program of their maker.</p></section></div>`;
}
