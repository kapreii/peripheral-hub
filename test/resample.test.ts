import { describe, expect, test } from "vitest";
import { lift, resize, sharpen } from "../src/ui/resample.ts";

const picture = (w: number, h: number, at: (x: number, y: number) => [number, number, number, number]) => {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set(at(x, y), (y * w + x) * 4);
  return d;
};
/** How far pixels are from their average: what the eye sees as grain. */
const graininess = (d: Uint8ClampedArray) => { let n = 0, sum = 0, sq = 0; for (let i = 0; i < d.length; i += 4) { n++; sum += d[i]; sq += d[i] ** 2; } return Math.sqrt(sq / n - (sum / n) ** 2); };
/** What canvas does when asked to draw a picture smaller: looks at the four nearest pixels and skips the rest. */
function quick(d: Uint8ClampedArray, w: number, h: number, W: number, H: number) {
  return picture(W, H, (X, Y) => {
    const fx = (X + 0.5) * w / W - 0.5, fy = (Y + 0.5) * h / H - 0.5, x = Math.max(0, Math.floor(fx)), y = Math.max(0, Math.floor(fy)), a = fx - x, b = fy - y;
    const p = (i: number, j: number, c: number) => d[(Math.min(h - 1, j) * w + Math.min(w - 1, i)) * 4 + c];
    return [0, 1, 2, 3].map((c) => (p(x, y, c) * (1 - a) + p(x + 1, y, c) * a) * (1 - b) + (p(x, y + 1, c) * (1 - a) + p(x + 1, y + 1, c) * a) * b) as [number, number, number, number];
  });
}

describe("making a photo smaller", () => {
  test("fine grain in the plastic averages out instead of turning into noise", () => {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const grain = picture(700, 300, () => { const v = 60 + Math.round(rnd() * 60); return [v, v, v, 255]; });
    const good = graininess(resize(grain, 700, 300, 200, 86).data), bad = graininess(quick(grain, 700, 300, 200, 86));
    // Averaging about 12 pixels instead of the nearest 4 should leave some 60 % of the noise (the square root of 4 / 12).
    expect(good / bad).toBeLessThan(0.65);
  });
  test("a plain area keeps its exact color", () => {
    const d = resize(picture(90, 90, () => [47, 120, 200, 255]), 90, 90, 31, 31).data;
    expect([...d.slice(0, 4), ...d.slice(-4)]).toEqual([47, 120, 200, 255, 47, 120, 200, 255]);
  });
  test("light is added up as light, so thin white letters on dark keys stay bright", () => {
    // One white line in four: a quarter of the light is 137 on screen, not 64.
    const d = resize(picture(400, 40, (x) => (x % 4 ? [0, 0, 0, 255] : [255, 255, 255, 255])), 400, 40, 100, 10).data;
    expect(d[(5 * 100 + 50) * 4]).toBeGreaterThan(125);
    expect(d[(5 * 100 + 50) * 4]).toBeLessThan(150);
  });
  test("the outline doesn't pick up the color of what was cut away", () => {
    const d = resize(picture(90, 30, (x) => (x < 45 ? [200, 30, 30, 255] : [255, 255, 255, 0])), 90, 30, 30, 10).data;
    for (let x = 0; x < 30; x++) { const i = (5 * 30 + x) * 4; if (d[i + 3] > 12) expect(d[i + 1], `x ${x}`).toBeLessThan(60); }
  });
  test("a photo is never blown up past its own pixels", () => {
    const r = resize(picture(20, 10, () => [9, 9, 9, 255]), 20, 10, 100, 50);
    expect([r.w, r.h]).toEqual([20, 10]);
  });
});

describe("finishing touches", () => {
  test("sharpening makes edges steeper and leaves flat areas alone", () => {
    const d = picture(20, 5, (x) => (x < 9 ? [80, 80, 80, 255] : x === 9 ? [120, 120, 120, 255] : [160, 160, 160, 255])), before = d.slice();
    sharpen(d, 20, 5, 0.5);
    const at = (a: Uint8ClampedArray, x: number) => a[(2 * 20 + x) * 4];
    expect([at(d, 2), at(d, 17)]).toEqual([80, 160]);
    expect(at(d, 10) - at(d, 8)).toBeGreaterThan(at(before, 10) - at(before, 8));
  });
  test("lifting the shadows shows a black device without washing out its letters", () => {
    const d = picture(3, 1, (x) => ([[20, 20, 20, 255], [128, 128, 128, 255], [250, 250, 250, 255]] as [number, number, number, number][])[x]);
    lift(d, 0.2);
    expect(d[0]).toBeGreaterThan(26); expect(d[8]).toBeLessThanOrEqual(255); expect(d[8] - 250).toBeLessThan(4);
  });
});
