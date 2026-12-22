// The desk on the home screen: a mat with your devices lying on it. It is one still picture. Nothing on it
// follows the keys or the pointer, so it costs nothing while you type, play or move the mouse.
import { WOOTING_60HE_LAYOUT } from "../drivers/wooting/layout.ts";
import { esc, MOUSE_3D } from "./parts.ts";
import { deskVars, THEMES, themeVars, type DeskChoice, type ThemeId } from "./themes.ts";

export interface PhotoView {
  /** Address inside the hub (blob:), never a website's. */
  src: string;
  w: number; h: number;
  /** Stands free of its background. */
  cutout: boolean;
  site: string;
  colors: readonly string[];
  color: string | null;
  own: boolean;
}

const image = (p: PhotoView) => `<img src="${esc(p.src)}" width="${p.w}" height="${p.h}" alt="" decoding="sync" draggable="false">`;

/** Six sheets of paper, cut in waves and stacked, in the theme's colors. One drawing. */
export const matArt = (() => {
  const W = 1400, H = 520, n = 28;
  const sheets = Array.from({ length: 6 }, (_, i) => {
    const y = (x: number) => H * (0.02 + i * 0.2) + (0.5 - x / W) * H * 0.62 + Math.sin(x / (170 + i * 26) + i * 1.9) * (30 + i * 5) + Math.sin(x / 83 + i) * 7;
    const at = Array.from({ length: n + 1 }, (_, k) => { const x = (k / n) * (W + 80) - 40; return [Math.round(x), Math.round(y(x))]; });
    let d = `M${at[0][0]} ${at[0][1]}`;
    for (let k = 1; k < at.length - 1; k++) d += `Q${at[k][0]} ${at[k][1]} ${(at[k][0] + at[k + 1][0]) / 2} ${(at[k][1] + at[k + 1][1]) / 2}`;
    return `<path class="edge" d="${d}"/><path d="${d}V${H + 60}H-40z" style="fill:var(--s${i + 1})"/><path class="rim" d="${d}"/>`;
  }).join("");
  return `<svg class="mat" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${sheets}</svg>`;
})();

/** The 60HE from above, for when there is no photo. */
const KEYBOARD = (() => {
  const u = 140, top = 48, row = 141;
  const keys = WOOTING_60HE_LAYOUT.map((keys, r) => {
    let x = 39;
    return keys.map((k) => {
      const w = k.width * u, at = [x + 5, top + r * row + 4]; x += w;
      return `<rect x="${at[0]}" y="${at[1]}" width="${w - 10}" height="${row - 12}" rx="16"/><text x="${at[0] + (w - 10) / 2}" y="${at[1] + 48}">${esc(k.label)}</text>`;
    }).join("");
  }).join("");
  return `<svg class="drawn-kb" viewBox="0 0 2178 850" aria-hidden="true"><rect class="case" width="2178" height="850" rx="30"/><path class="lip" d="M0 772H2178V820a30 30 0 0 1-30 30H30a30 30 0 0 1-30-30z"/>${keys}</svg>`;
})();
export const keyboardArt = (photo: PhotoView | null): string => (photo ? still(photo) : KEYBOARD);

function still(p: PhotoView, cls = "still"): string {
  return p.cutout ? `<span class="${cls}" style="aspect-ratio:${p.w}/${p.h}" aria-hidden="true">${image(p)}</span>` : `<span class="print" aria-hidden="true">${image(p)}</span>`;
}

/** The mouse as it lies on the desk. */
export const mouseStill = (photo: PhotoView | null): string => (photo ? still(photo, "still upright") : MOUSE_3D.replace(/ data-part="\w+"/g, ""));

/** The buttons on G-Wolves' top view of the Lycan. The photo's own outline trims what sticks out. */
const ZONES: [string, string][] = [
  ["left", "polygon(3% 0, 43% 0, 43% 26%, 49.4% 27%, 49.4% 38%, 34% 37.2%, 18% 35%, 4% 31.5%)"],
  ["right", "polygon(97% 0, 57% 0, 57% 26%, 50.6% 27%, 50.6% 38%, 66% 37.2%, 82% 35%, 96% 31.5%)"],
  ["middle", "inset(6% 42% 75% 43%)"],
];
/** The mouse on its own screen, where its buttons light up while you try them. */
export function mouseArt(photo: PhotoView | null, zones: boolean): string {
  if (!photo) return MOUSE_3D;
  if (!photo.cutout || photo.own || !zones) return mouseStill(photo);
  return `<span class="still upright mouse-real" style="aspect-ratio:${photo.w}/${photo.h};--photo:url(${esc(photo.src)})" aria-hidden="true">${image(photo)}`
    + ZONES.map(([part, cut]) => `<i class="zone${part === "middle" ? " m-wheel" : ""}" data-part="${part}" style="clip-path:${cut}"></i>`).join("")
    + `<i class="thumb" data-part="forward" style="top:30%"></i><i class="thumb" data-part="back" style="top:45.5%"></i></span>`;
}

/** Colors the maker sells it in. The devices themselves don't say which one they are. */
export function colorPicker(id: string, photo: PhotoView | null | undefined): string {
  if (!photo || photo.colors.length < 2) return "";
  return `<label class="tiny">Color <select data-edit="photoColor" data-id="${esc(id)}">${photo.colors.map((c) => `<option value="${esc(c)}"${c === photo.color ? " selected" : ""}>${esc(c)}</option>`).join("")}</select></label>`;
}

const strip = (v: Record<string, string>) => `linear-gradient(172deg,${[1, 2, 3, 4, 5, 6].map((n, i) => `var(--s${n}) ${[0, 18.6, 36.6, 54.6, 70.6, 85.6][i]}% ${[18, 36, 54, 70, 85, 100][i]}%`).join(",").replace(/var\((--s\d)\)/g, (_, k) => v[k])})`;
/** Every theme as a small desk in its own colors. */
export function themePicker(chosen: ThemeId): string {
  return `<div class="themes">${THEMES.map(({ id, name }) => {
    const v = themeVars(id);
    return `<button class="theme" data-action="theme" data-theme="${id}" aria-pressed="${id === chosen}" style="--p:${v["--bg-bottom"]};--i:${v["--text"]};--b:${v["--accent"]};--l:${v["--edge"]}"><i style="background:${strip(v)}"></i><span>${esc(name)}</span></button>`;
  }).join("")}</div>`;
}
/** The desk on its own: like the theme, like another theme's, or any color. */
export function deskPicker(theme: ThemeId, desk: DeskChoice): string {
  const own = desk?.startsWith("#") ? desk : null, chip = (id: string, name: string, from: string) =>
    `<button class="desk-chip" data-action="desk" data-desk="${id}" aria-pressed="${(desk ?? "") === id}"><i style="background:${strip(deskVars(from))}"></i>${esc(name)}</button>`;
  return `<div class="desks">${chip("", "Same as theme", theme)}${THEMES.map((t) => chip(t.id, t.name, t.id)).join("")}
<label class="desk-chip own" data-desk-own${own ? " data-on" : ""}><input type="color" data-edit="deskColor" value="${esc(own ?? deskVars(desk ?? theme)["--s4"])}"> My own color</label></div>`;
}

export interface LookRow { id: string; name: string; photo: PhotoView | null }
/** Where the device pictures come from. */
export function photoSection(on: boolean, rows: readonly LookRow[]): string {
  const list = rows.map(({ id, name, photo }) => {
    const from = !photo ? (on ? "No photo found, so the hub draws it" : "Drawn by the hub") : photo.own ? "Your own photo" : `Photo from ${esc(photo.site)}`;
    return `<li><span><b>${esc(name)}</b><span class="small">${from}</span></span>${colorPicker(id, photo)}<button class="chip" data-action="own-photo" data-id="${esc(id)}">Use my own photo</button>${photo?.own ? `<button class="chip" data-action="own-photo-clear" data-id="${esc(id)}">Remove mine</button>` : ""}</li>`;
  }).join("");
  return `<section class="hue-rose" data-look><h2>Device photos</h2>
<label class="toggle"><input type="checkbox" class="switch" data-edit="photos"${on ? " checked" : ""}> <span>Get photos of my devices from the maker's website</span></label>
${rows.length ? `<ul class="photo-list">${list}</ul>` : ""}</section>`;
}
