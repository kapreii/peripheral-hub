// Your devices as pictures, for the home screen and the corners of other screens. They are still pictures: nothing on
// the home screen follows the keys or the pointer, so it costs nothing while you type, play or move the mouse.
import { WOOTING_60HE_LAYOUT } from "../drivers/wooting/layout.ts";
import { esc, MOUSE_3D } from "./parts.ts";
import { deskVars, glowOf, isColor, THEMES, themeVars, type Custom, type DeskChoice, type GlowChoice, type ThemeId } from "./themes.ts";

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

const image = (p: PhotoView) => `<img src="${esc(p.src)}" data-fit="${esc(p.src)}" width="${p.w}" height="${p.h}" alt="" decoding="sync" draggable="false">`;

/** A small picture of a device. Photos are dark devices on nothing, so they get a lit piece of the desk behind them. */
export const thumb = (p: PhotoView): string => `<span class="thumb-photo">${p.cutout ? `<span class="fitted" style="aspect-ratio:${p.w}/${p.h};--ar:${p.w / p.h}">${image(p)}</span>` : `<img src="${esc(p.src)}" alt="" decoding="sync">`}</span>`;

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
  return p.cutout ? `<span class="${cls}" style="aspect-ratio:${p.w}/${p.h};--ar:${p.w / p.h};--natural:${p.h}px" aria-hidden="true">${image(p)}</span>` : `<span class="print" aria-hidden="true">${image(p)}</span>`;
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

const swatch = (color: string) => `<i style="background:${color}"></i>`;
/** Every theme as a small piece of itself: its background, its desk, its highlight. The last one is your own. */
export function themePicker(chosen: ThemeId, custom: Custom): string {
  const card = (id: string, name: string) => {
    const v = themeVars(id, custom);
    return `<button class="theme" data-action="theme" data-theme="${id}" aria-pressed="${id === chosen}" style="--p:${v["--bg-top"]};--i:${v["--text"]};--b:${v["--accent"]};--l:${v["--line"]};--m:${v["--s3"]};--n:${v["--s1"]}"><i></i><span>${esc(name)}</span></button>`;
  };
  return `<div class="themes">${THEMES.map(({ id, name }) => card(id, name)).join("")}${card("custom", "Your own")}</div>
${chosen !== "custom" ? "" : `<div class="own-colors"><label class="pick"><span>Background</span> <input type="color" data-edit="customGround" value="${esc(custom.ground)}"></label>
<label class="pick"><span>Highlight</span> <input type="color" data-edit="customAccent" value="${esc(custom.accent)}"></label>
<p class="hint">The hub works out the rest from these two, and keeps the background dark enough to read on.</p></div>`}`;
}
/** One color out of a few, or any other: for the desk and for the glow. */
const chip = (action: string, id: string, name: string, color: string, on: boolean) => `<button class="color-chip" data-action="${action}" data-${action}="${esc(id)}" aria-pressed="${on}">${swatch(color)}${esc(name)}</button>`;
const anyColor = (edit: string, own: string | null, start: string) => `<label class="color-chip own" data-${edit === "deskColor" ? "desk" : "glow"}-own${own ? " data-on" : ""}><input type="color" data-edit="${edit}" value="${esc(own ?? start)}"> My own color</label>`;
/** The desk on its own: like the theme, like another theme's, or any color. */
export function deskPicker(theme: ThemeId, desk: DeskChoice, custom: Custom): string {
  const own = isColor(desk) ? desk : null, shade = (id: string) => deskVars(id, custom)["--s3"];
  return `<div class="color-chips">${chip("desk", "", "Same as theme", shade(theme), desk === null)}${THEMES.map((t) => chip("desk", t.id, t.name, shade(t.id), desk === t.id)).join("")}${anyColor("deskColor", own, shade(desk ?? theme))}</div>`;
}
/** The light under the devices: the theme's highlight, any color, or none. */
export function glowPicker(theme: ThemeId, glow: GlowChoice, custom: Custom): string {
  const accent = themeVars(theme, custom)["--accent"], own = isColor(glow) ? glow : null;
  return `<div class="color-chips">${chip("glow", "", "Same as theme", accent, glow === null)}${anyColor("glowColor", own, glowOf(glow, accent) ?? accent)}${chip("glow", "off", "No glow", "transparent", glow === "off")}</div>`;
}

export interface LookRow { id: string; name: string; photo: PhotoView | null }
/** Where the device pictures come from. */
export function photoSection(on: boolean, rows: readonly LookRow[]): string {
  const list = rows.map(({ id, name, photo }) => {
    const from = !photo ? (on ? "No photo found, so the hub draws it" : "Drawn by the hub") : photo.own ? "Your own photo" : `Photo from ${esc(photo.site)}`;
    return `<li><span><b>${esc(name)}</b><span class="small">${from}</span></span>${colorPicker(id, photo)}<button class="chip" data-action="own-photo" data-id="${esc(id)}">Use my own photo</button>${photo?.own ? `<button class="chip" data-action="own-photo-clear" data-id="${esc(id)}">Remove mine</button>` : ""}</li>`;
  }).join("");
  return `<section data-look><h2>Device photos</h2>
<label class="toggle"><input type="checkbox" class="switch" data-edit="photos"${on ? " checked" : ""}> <span>Get photos of my devices from the maker's website</span></label>
${rows.length ? `<ul class="photo-list">${list}</ul>` : ""}</section>`;
}
