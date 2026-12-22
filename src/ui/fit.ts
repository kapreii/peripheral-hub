// Shows every device photo at exactly the pixels it takes up on this screen. A picture that already has the right size
// is shown as it is; left to the browser it would be stretched to fit, which looks soft and grainy.
import { lift, resize, sharpen } from "./resample.ts";

const SHARPEN = 0.4, LIFT = 0.18;
/** Finished pictures by photo and size, newest last. */
const made = new Map<string, string>(), making = new Set<string>();
const KEEP = 14;
const ratio = () => window.devicePixelRatio || 1;

async function make(full: string, w: number, h: number, keyboard: boolean): Promise<string | null> {
  const img = new Image();
  img.src = full;
  try { await img.decode(); } catch { return null; }
  const c = document.createElement("canvas");
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const small = resize(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, w, h);
  if (keyboard) lift(small.data, LIFT); // black keys on a dark desk; a black mouse is meant to look black
  sharpen(small.data, small.w, small.h, SHARPEN);
  c.width = small.w; c.height = small.h;
  g.putImageData(new ImageData(small.data as Uint8ClampedArray<ArrayBuffer>, small.w, small.h), 0, 0);
  const blob = await new Promise<Blob | null>((done) => c.toBlob(done, "image/png"));
  return blob && URL.createObjectURL(blob);
}

/** Call after every redraw and when the window changes size. */
export function fitPhotos(root: ParentNode): void {
  for (const img of root.querySelectorAll<HTMLImageElement>("img[data-fit]")) {
    const full = img.dataset.fit!, box = img.parentElement!;
    const w = Math.round(box.clientWidth * ratio()), h = Math.round(box.clientHeight * ratio());
    if (!w || !h) continue;
    // Whole pixels, so nothing between two of them has to be guessed.
    const wide = `${w / ratio()}px`, high = `${h / ratio()}px`;
    if (img.style.width !== wide || img.style.height !== high) { img.style.width = wide; img.style.height = high; }
    const key = `${full}@${w}x${h}`, ready = made.get(key);
    if (ready) { if (img.src !== ready) img.src = ready; continue; }
    if (making.has(key)) continue;
    making.add(key);
    void make(full, w, h, !box.classList.contains("upright")).then((src) => {
      making.delete(key);
      if (!src) return;
      made.set(key, src);
      for (const [old, url] of made) { if (made.size <= KEEP) break; if (old === key) continue; made.delete(old); URL.revokeObjectURL(url); }
      fitPhotos(root);
    });
  }
}
/** A photo was replaced: its finished pictures are no longer needed. */
export function forgetPhoto(full: string): void {
  for (const [key, url] of made) if (key.startsWith(`${full}@`)) { made.delete(key); URL.revokeObjectURL(url); }
}
