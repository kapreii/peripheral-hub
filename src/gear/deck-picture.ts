// The pictures on a deck's keys: the hub's own signs, or a picture of the user's, with the title below.
import type { DeckKey } from "./deck.ts";

/** Drawn on a field of 28 by 28, as lines. */
export const SIGNS: Record<string, string> = {
  app: "M5 6h18v16H5z M5 11h18 M8 8.5h.01 M11 8.5h.01", web: "M14 4a10 10 0 1 0 .01 0z M4 14h20 M14 4c4 3 4 17 0 20 M14 4c-4 3-4 17 0 20", folder: "M4 8V21h20V10H14l-2.5-3H4z",
  keys: "M3 8h22v12H3z M7 12h.01 M11 12h.01 M15 12h.01 M19 12h.01 M9 16h10", text: "M6 7h16 M14 7v15 M10 22h8", play: "M9 6l13 8-13 8z", pause: "M9 6v16 M19 6v16", next: "M6 6l11 8-11 8z M21 6v16", previous: "M22 6l-11 8 11 8z M7 6v16", stop: "M7 7h14v14H7z",
  louder: "M4 11v6h4l6 5V6l-6 5z M18 14h7 M21.5 10.5v7", quieter: "M4 11v6h4l6 5V6l-6 5z M18 14h7", mute: "M4 11v6h4l6 5V6l-6 5z M18.5 11l6 6 M24.5 11l-6 6",
  mic: "M14 3.5a3.5 3.5 0 0 0-3.5 3.5v5.5a3.5 3.5 0 0 0 7 0V7A3.5 3.5 0 0 0 14 3.5z M6.5 13a7.5 7.5 0 0 0 15 0 M14 20.5V25 M10 25h8", headset: "M5 17v-3a9 9 0 0 1 18 0v3 M4 16h4.5v7H4z M19.5 16H24v7h-4.5z", filters: "M6 5v8 M6 18v5 M14 5v3 M14 13v10 M22 5v10 M22 20v3 M3.5 15.5h5 M11.5 10.5h5 M19.5 17.5h5",
  horn: "M5 12v5h3l12 5V7L8 12z M9 17l1.5 6h3L12 18", music: "M10 21V7l12-2v14 M10 21a3 3 0 1 1-6 0 3 3 0 0 1 6 0z M22 19a3 3 0 1 1-6 0 3 3 0 0 1 6 0z", page: "M8 4h9l4 4v16H8z M17 4v4h4", right: "M6 14h16 M15 7l7 7-7 7", left: "M22 14H6 M13 7l-7 7 7 7",
  bulb: "M10 19a7 7 0 1 1 8 0v2h-8z M11 24.5h6", dim: "M10 19a7 7 0 1 1 8 0v2h-8z M11 24.5h6 M5 5l18 18", scene: "M4 6h20v13H4z M14 19v4 M9 23h10", record: "M14 6a8 8 0 1 0 .01 0z M14 11a3 3 0 1 0 .01 0z", stream: "M14 14h.01 M10 18a5.5 5.5 0 0 1 0-8 M18 18a5.5 5.5 0 0 0 0-8 M7 21.5a11 11 0 0 1 0-15 M21 21.5a11 11 0 0 0 0-15", replay: "M6 14a8 8 0 1 0 3-6.2 M6 5v5h5",
  star: "M14 4l3 6.8 7.300.8-5.5 5 1.6 7.3L14 20.2 7.6 23.9l1.6-7.3-5.5-5 7.3-.8z", heart: "M14 23C6 17 4 14 4 10.5A5 5 0 0 1 14 9a5 5 0 0 1 10 1.5C24 14 22 17 14 23z", home: "M4 14L14 5l10 9 M7 12v11h14V12", bell: "M7 19V13a7 7 0 0 1 14 0v6l2 2H5z M12 24h4", game: "M9 8h10c3.6 0 5.2 2.4 5.9 6.2l.8 4.3c.6 3.4-3.2 4.7-5 1.7L19.3 18H8.7l-1.4 2.2c-1.8 3-5.6 1.7-5-1.7l.8-4.3C3.8 10.4 5.4 8 9 8z M8 13h3 M9.5 11.5v3", chat: "M4 6h20v13H13l-5 4v-4H4z", camera: "M4 9h5l2-3h6l2 3h5v13H4z M14 12a3.5 3.5 0 1 0 .01 0z",
};

const SIZE = 144;
const light = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return (r * 299 + g * 587 + b * 114) / 1000 > 150; };
const load = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error("no picture")); i.src = src; });

/** One key's finished picture. `lit`: what it switches is on right now. */
export async function paintKey(k: Pick<DeckKey, "title" | "color" | "icon" | "picture">, lit: boolean): Promise<string> {
  const c = document.createElement("canvas"); c.width = c.height = SIZE; const g = c.getContext("2d")!, ink = light(k.color) ? "#16181b" : "#ffffff", title = k.title.trim();
  g.fillStyle = k.color; g.fillRect(0, 0, SIZE, SIZE); const shade = g.createLinearGradient(0, 0, 0, SIZE); shade.addColorStop(0, "#ffffff1c"); shade.addColorStop(1, "#00000030"); g.fillStyle = shade; g.fillRect(0, 0, SIZE, SIZE);
  if (k.picture) { const i = await load(k.picture).catch(() => null); if (i) { const s = Math.max(SIZE / i.width, SIZE / i.height), w = i.width * s, h = i.height * s; g.drawImage(i, (SIZE - w) / 2, (SIZE - h) / 2, w, h); } }
  else if (k.icon && SIGNS[k.icon]) { const s = title ? 2.9 : 3.8; g.save(); g.translate(SIZE / 2 - 14 * s, title ? 14 : SIZE / 2 - 14 * s); g.scale(s, s); g.strokeStyle = ink; g.lineWidth = 2; g.lineCap = g.lineJoin = "round"; g.stroke(new Path2D(SIGNS[k.icon])); g.restore(); }
  if (title) {
    const alone = !k.icon && !k.picture, lines = alone ? wrap(title) : [title]; let px = alone ? 34 : 25; const font = () => { g.font = `650 ${px}px "Atkinson Hyperlegible Next Variable", "Segoe UI", sans-serif`; };
    font(); while (px > 13 && lines.some((l) => g.measureText(l).width > SIZE - 14)) { px--; font(); }
    g.textAlign = "center"; g.textBaseline = "middle"; const top = alone ? SIZE / 2 - ((lines.length - 1) * px * 1.15) / 2 : SIZE - 21;
    if (k.picture) { const f = g.createLinearGradient(0, SIZE - 60, 0, SIZE); f.addColorStop(0, "#00000000"); f.addColorStop(1, "#000000cc"); g.fillStyle = f; g.fillRect(0, SIZE - 60, SIZE, 60); }
    g.fillStyle = k.picture ? "#ffffff" : ink; lines.forEach((l, i) => g.fillText(l, SIZE / 2, top + i * px * 1.15, SIZE - 8));
  }
  if (lit) { g.strokeStyle = "#ff5a4f"; g.lineWidth = 12; g.strokeRect(6, 6, SIZE - 12, SIZE - 12); g.fillStyle = "#ff5a4f"; g.beginPath(); g.arc(SIZE - 24, 24, 9, 0, 7); g.fill(); }
  return c.toDataURL("image/png");
}
function wrap(text: string): string[] { const out: string[] = []; for (const w of text.split(/\s+/)) { const l = out.at(-1); if (l !== undefined && (l + " " + w).length <= 9) out[out.length - 1] = `${l} ${w}`; else out.push(w); } return out.slice(0, 3); }

/** A file of the user's, small enough to keep. */
export async function smallPicture(file: File | null | undefined): Promise<string | null> {
  if (!file) return null; const url = URL.createObjectURL(file);
  try { const i = await load(url), c = document.createElement("canvas"), s = Math.max(SIZE / i.width, SIZE / i.height); c.width = c.height = SIZE; const g = c.getContext("2d")!; g.imageSmoothingQuality = "high"; g.drawImage(i, (SIZE - i.width * s) / 2, (SIZE - i.height * s) / 2, i.width * s, i.height * s); return c.toDataURL("image/png"); } finally { URL.revokeObjectURL(url); }
}
