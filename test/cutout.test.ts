import { expect, test } from "vitest";
import { contentBox, cutOut } from "../src/ui/cutout.ts";
/** w x h picture; `at` returns [r,g,b,a]. */
const pic = (w: number, h: number, at: (x: number, y: number) => number[]) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(at(x, y), (y * w + x) * 4); return d; };
const inside = (x: number, y: number) => x >= 5 && x < 15 && y >= 4 && y < 16;
test("finds the device inside a transparent picture", () => {
  expect(contentBox(pic(20, 20, (x, y) => [0, 0, 0, inside(x, y) ? 255 : 0]), 20, 20)).toEqual({ x: 5, y: 4, w: 10, h: 12 });
});
test("removes a plain studio background from the outside in, and keeps white parts of the device", () => {
  const d = pic(20, 20, (x, y) => (inside(x, y) && !(x === 10 && y === 10) ? [40, 40, 40, 255] : [252, 252, 252, 255]));
  expect(cutOut(d, 20, 20)).toBe(true);
  expect(d[3]).toBe(0); expect(d[(10 * 20 + 10) * 4 + 3]).toBe(255); expect(d[(8 * 20 + 8) * 4 + 3]).toBe(255);
});
test("leaves a photo with a real scene alone", () => {
  const d = pic(20, 20, (x, y) => [x * 12, y * 12, 90, 255]);
  expect(cutOut(d, 20, 20)).toBe(false); expect(d[3]).toBe(255);
});
test("a transparent picture already is a cut-out", () => expect(cutOut(pic(20, 20, (x, y) => [9, 9, 9, inside(x, y) ? 255 : 0]), 20, 20)).toBe(true));
test("leaves it alone when nearly everything would go: a white device on white", () => {
  const d = pic(20, 20, (x, y) => (x === 10 && y === 10 ? [0, 0, 0, 255] : [250, 250, 250, 255]));
  expect(cutOut(d, 20, 20)).toBe(false);
});
