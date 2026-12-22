// Makes photos smaller the slow, careful way. A browser looks at four neighbouring pixels and skips the rest, which
// turns the texture of black plastic into grain; doing that twice also makes it blurry.

/** sRGB value to light, and back. */
const LIGHT = Float32Array.from({ length: 256 }, (_, v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
const SHOWN = Uint8ClampedArray.from({ length: 4097 }, (_, i) => { const x = i / 4096; return Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055)); });
const shown = (x: number) => SHOWN[x <= 0 ? 0 : x >= 1 ? 4096 : Math.round(x * 4096)];

/** Lanczos: every pixel under the new one counts, by how close it is. */
const kernel = (x: number) => (x === 0 ? 1 : Math.abs(x) >= 3 ? 0 : (3 * Math.sin(Math.PI * x) * Math.sin((Math.PI * x) / 3)) / (Math.PI * Math.PI * x * x));
function weights(from: number, to: number) {
  const step = from / to, reach = 3 * step;
  return Array.from({ length: to }, (_, i) => {
    const mid = (i + 0.5) * step - 0.5, first = Math.max(0, Math.ceil(mid - reach)), last = Math.min(from - 1, Math.floor(mid + reach));
    const w = Float32Array.from({ length: last - first + 1 }, (_, k) => kernel((first + k - mid) / step)), sum = w.reduce((a, b) => a + b, 0);
    return { first, w: w.map((x) => x / sum) };
  });
}

/** RGBA pixels at a smaller size; the same pixels when the new size is not smaller. */
export function resize(d: Uint8ClampedArray, w: number, h: number, W: number, H: number): { data: Uint8ClampedArray; w: number; h: number } {
  if (W >= w || H >= h) return { data: d, w, h };
  const across = weights(w, W), down = weights(h, H), rows = new Float32Array(W * h * 4);
  // Colors are weighed by how solid they are, so nothing leaks in from the part that was cut away.
  const line = new Float32Array(w * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0, i = y * w * 4, o = 0; x < w; x++, i += 4, o += 4) { const a = d[i + 3] / 255; line[o] = LIGHT[d[i]] * a; line[o + 1] = LIGHT[d[i + 1]] * a; line[o + 2] = LIGHT[d[i + 2]] * a; line[o + 3] = a; }
    for (let X = 0, o = y * W * 4; X < W; X++, o += 4) {
      const { first, w: k } = across[X];
      let r = 0, g = 0, b = 0, a = 0;
      for (let j = 0, i = first * 4; j < k.length; j++, i += 4) { const t = k[j]; r += line[i] * t; g += line[i + 1] * t; b += line[i + 2] * t; a += line[i + 3] * t; }
      rows[o] = r; rows[o + 1] = g; rows[o + 2] = b; rows[o + 3] = a;
    }
  }
  const out = new Uint8ClampedArray(W * H * 4), sum = new Float32Array(W * 4);
  for (let Y = 0; Y < H; Y++) {
    sum.fill(0);
    const { first, w: k } = down[Y];
    for (let j = 0; j < k.length; j++) { const t = k[j]; for (let o = 0, i = (first + j) * W * 4; o < sum.length; o++, i++) sum[o] += rows[i] * t; }
    for (let o = 0, i = Y * W * 4; o < sum.length; o += 4, i += 4) {
      const a = Math.min(1, sum[o + 3]);
      if (a < 0.002) continue;
      out[i] = shown(sum[o] / a); out[i + 1] = shown(sum[o + 1] / a); out[i + 2] = shown(sum[o + 2] / a); out[i + 3] = Math.round(a * 255);
    }
  }
  return { data: out, w: W, h: H };
}

/** Brings edges back that a smaller size softens. Works on solid pixels only, so the outline stays clean. */
export function sharpen(d: Uint8ClampedArray, w: number, h: number, amount: number): void {
  const old = d.slice(), row = w * 4;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = (y * w + x) * 4;
    if (old[i + 3] < 250 || old[i - 1] < 250 || old[i + 7] < 250 || old[i - row + 3] < 250 || old[i + row + 3] < 250) continue;
    for (let c = i; c < i + 3; c++) d[c] = old[c] + amount * (old[c] - (old[c] * 4 + old[c - 4] + old[c + 4] + old[c - row] + old[c + row]) / 8);
  }
}

/** Lightens the dark parts, so a black device stands out from a dark desk. White stays where it is. */
export function lift(d: Uint8ClampedArray, amount: number): void {
  const curve = Uint8ClampedArray.from({ length: 256 }, (_, v) => { const x = v / 255; return Math.round(255 * (x + amount * x * (1 - x) ** 2 * 2.2)); });
  for (let i = 0; i < d.length; i += 4) { d[i] = curve[d[i]]; d[i + 1] = curve[d[i + 1]]; d[i + 2] = curve[d[i + 2]]; }
}
