// Lifts a device out of its product photo so it can lie on the hub's desk.
export interface Box { x: number; y: number; w: number; h: number }

/** The part of the picture that is not transparent. */
export function contentBox(d: Uint8ClampedArray, w: number, h: number): Box | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 128) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/**
 * Makes a plain studio background transparent, in place. True when the device now stands free;
 * false, with the picture untouched, when the background is a real scene.
 */
export function cutOut(d: Uint8ClampedArray, w: number, h: number): boolean {
  const px = (x: number, y: number) => (y * w + x) * 4;
  const corners = [px(0, 0), px(w - 1, 0), px(0, h - 1), px(w - 1, h - 1)];
  if (corners.every((c) => d[c + 3] < 16)) return true;
  const ref = corners[0];
  const near = (i: number, tol: number) => Math.abs(d[i] - d[ref]) <= tol && Math.abs(d[i + 1] - d[ref + 1]) <= tol && Math.abs(d[i + 2] - d[ref + 2]) <= tol;
  if (!corners.every((c) => d[c + 3] > 240 && near(c, 6))) return false;
  // Spread in from the edges, so light parts inside the device stay.
  const seen = new Uint8Array(w * h), stack: number[] = [];
  const visit = (p: number) => { if (!seen[p] && near(p * 4, 9)) { seen[p] = 1; stack.push(p); } };
  for (let x = 0; x < w; x++) { visit(x); visit((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { visit(y * w); visit(y * w + w - 1); }
  let gone = stack.length;
  while (stack.length) {
    const p = stack.pop()!, x = p % w, before = stack.length;
    if (x > 0) visit(p - 1); if (x < w - 1) visit(p + 1); if (p >= w) visit(p - w); if (p < w * (h - 1)) visit(p + w);
    gone += stack.length - before;
  }
  if (gone > w * h * 0.96 || gone < w * h * 0.1) return false;
  for (let p = 0; p < seen.length; p++) if (seen[p]) d[p * 4 + 3] = 0;
  // Soften the outline by one pixel, which would otherwise carry a rim of the old background.
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const p = y * w + x;
    if (!seen[p]) { const open = seen[p - 1] + seen[p + 1] + seen[p - w] + seen[p + w]; if (open) d[p * 4 + 3] = 255 - open * 56; }
  }
  return true;
}

export interface ReadyPhoto { src: string; w: number; h: number; /** Stands free of its background. */ cutout: boolean }
/** The makers' largest photos, unchanged. They are made smaller once, for the size they are shown at (fit.ts). */
const MAX_SIDE = 3200;

/** Crops and cuts out a photo. Null when the file cannot be shown. */
export async function preparePhoto(src: string): Promise<ReadyPhoto | null> {
  const img = new Image();
  img.src = src;
  try { await img.decode(); } catch { return null; }
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const g = canvas.getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingQuality = "high";
  g.drawImage(img, 0, 0, w, h);
  const data = g.getImageData(0, 0, w, h), cutout = cutOut(data.data, w, h), box = cutout ? contentBox(data.data, w, h) : { x: 0, y: 0, w, h };
  if (!box) return null;
  const out = document.createElement("canvas");
  out.width = box.w; out.height = box.h;
  out.getContext("2d")!.putImageData(data, -box.x, -box.y);
  // A short address instead of the picture itself, so redrawing the page doesn't carry megabytes around.
  const blob = await new Promise<Blob | null>((done) => out.toBlob(done, "image/webp", 0.98));
  return blob && { src: URL.createObjectURL(blob), w: box.w, h: box.h, cutout };
}
