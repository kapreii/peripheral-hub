// Draws the program's icon: four keys with a mouse resting between them. node scripts/make-icon.mjs
// Every size is laid out on whole pixels of its own, so the small ones stay crisp. Needs rsvg-convert.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { PNG } from "pngjs";

const KEYS = [["#9a7fe0", "#5b4699"], ["#b27cc4", "#6f4684"], ["#7f66c9", "#47368a"], ["#eda593", "#a85f62"]]; // face, side
/** size: [gap between keys, mouse width, mouse height, space around the mouse, wheel width, wheel height, depth of the keys] */
const FIT = { 16: [2, 6, 10, 1, 2, 3, 0], 20: [2, 8, 12, 1, 2, 4, 1], 24: [2, 8, 14, 2, 2, 4, 1], 32: [2, 12, 20, 2, 2, 6, 2], 40: [4, 14, 24, 3, 2, 7, 2], 48: [4, 16, 28, 3, 4, 8, 3], 64: [4, 22, 38, 4, 4, 11, 4] };
export function iconSvg(size) {
  const k = size / 256, [gap, mw, mh, air, ww, wh, deep] = FIT[size] ?? [14, 88, 152, 15, 14, 42, 15].map((v) => v * k);
  const key = (size - gap) / 2, r = key * 0.26, far = size - key, mx = (size - mw) / 2, my = (size - mh) / 2;
  const keys = [[0, 0], [far, 0], [0, far], [far, far]].map(([x, y], i) => `<rect x="${x}" y="${y}" width="${key}" height="${key}" rx="${r}" fill="${KEYS[i][deep ? 1 : 0]}"/>${deep ? `<rect x="${x}" y="${y}" width="${key}" height="${key - deep}" rx="${r}" fill="${KEYS[i][0]}"/>` : ""}`).join("");
  // The dark rim is painted, not cut out, so the white mouse also shows on a light taskbar.
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">${keys}<rect x="${mx - air}" y="${my - air}" width="${mw + 2 * air}" height="${mh + 2 * air}" rx="${mw / 2 + air}" fill="#231a3a"/>
<rect x="${mx}" y="${my}" width="${mw}" height="${mh}" rx="${mw / 2}" fill="#fbf8ff"/><rect x="${(size - ww) / 2}" y="${my + Math.round(mh * 0.16)}" width="${ww}" height="${wh}" rx="${ww / 2}" fill="#4a3780"/></svg>`;
}
const png = (size) => execFileSync("rsvg-convert", ["-w", String(size), "-h", String(size)], { input: iconSvg(size) });

/** Windows' own bitmap form for the small sizes, which every part of Windows reads; PNG for the large one. */
function entry(size) {
  const file = png(size);
  if (size === 256) return file;
  const { data } = PNG.sync.read(file), head = Buffer.alloc(40), rows = Math.ceil(size / 32) * 4, out = Buffer.alloc(size * size * 4 + rows * size);
  head.writeUInt32LE(40, 0); head.writeInt32LE(size, 4); head.writeInt32LE(size * 2, 8); head.writeUInt16LE(1, 12); head.writeUInt16LE(32, 14); head.writeUInt32LE(out.length, 20);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const from = (y * size + x) * 4, to = ((size - 1 - y) * size + x) * 4;
    out[to] = data[from + 2]; out[to + 1] = data[from + 1]; out[to + 2] = data[from]; out[to + 3] = data[from + 3];
    if (data[from + 3] === 0) out[size * size * 4 + (size - 1 - y) * rows + (x >> 3)] |= 0x80 >> (x & 7);
  }
  return Buffer.concat([head, out]);
}
const root = new URL("..", import.meta.url).pathname, sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256], images = sizes.map(entry);
const dir = Buffer.alloc(6 + 16 * sizes.length);
dir.writeUInt16LE(1, 2); dir.writeUInt16LE(sizes.length, 4);
let at = dir.length;
sizes.forEach((s, i) => { const o = 6 + i * 16; dir[o] = dir[o + 1] = s % 256; dir.writeUInt16LE(1, o + 4); dir.writeUInt16LE(32, o + 6); dir.writeUInt32LE(images[i].length, o + 8); dir.writeUInt32LE(at, o + 12); at += images[i].length; });
mkdirSync(`${root}build`, { recursive: true }); mkdirSync(`${root}electron/icons`, { recursive: true });
writeFileSync(`${root}build/icon.ico`, Buffer.concat([dir, ...images]));
writeFileSync(`${root}build/icon.svg`, iconSvg(256));
for (const [name, s] of [["tray", 16], ["tray@1.25x", 20], ["tray@1.5x", 24], ["tray@2x", 32]]) writeFileSync(`${root}electron/icons/${name}.png`, png(s));
