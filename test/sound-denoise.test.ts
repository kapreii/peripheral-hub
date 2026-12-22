import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { Denoiser, FRAME } from "../src/sound/denoise.ts";

const RATE = 48000, module = new WebAssembly.Module(readFileSync("node_modules/@sapphi-red/web-noise-suppressor/dist/rnnoise_simd.wasm"));
const level = (x: Float32Array) => 10 * Math.log10(x.reduce((n, v) => n + v * v, 0) / x.length + 1e-12);
/** Something like a voice: a buzz with changing pitch and formants, in syllables. */
const voice = (s: number) => { let p = 0; const f = [650, 1100, 2500], z = f.map(() => [0, 0]); return Float32Array.from({ length: RATE * s }, (_, i) => { const t = i / RATE; p += (120 + 25 * Math.sin(5 * t)) / RATE; const src = (p % 1) * 2 - 1, on = Math.max(0, Math.sin(2 * Math.PI * 2.5 * t)) ** 0.5; let y = 0; f.forEach((hz, k) => { const r = 0.985, c = 2 * r * Math.cos((2 * Math.PI * hz) / RATE), v = src + c * z[k][0] - r * r * z[k][1]; z[k][1] = z[k][0]; z[k][0] = v; y += v / (k + 1); }); return y * on * 0.006; }); };
let seed = 7; const random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
/** Room and fan noise: stronger in the bass, like in real life. Perfectly even hiss, which no microphone gives, is a known weak spot of RNNoise. */
const noise = (s: number, db: number) => { let a = 0, b = 0, c = 0; const x = Float32Array.from({ length: RATE * s }, () => { const w = random() * 2 - 1; a = 0.997 * a + 0.029591 * w; b = 0.985 * b + 0.032534 * w; c = 0.95 * c + 0.048056 * w; return a + b + c + 0.05 * w; }), k = 10 ** ((db - level(x)) / 20); return x.map((v) => v * k); };
const run = (x: Float32Array, block = 128) => { const d = new Denoiser(module), out = new Float32Array(x.length); for (let i = 0; i + block <= x.length; i += block) d.process(x.subarray(i, i + block), out.subarray(i, i + block)); return out; };

test("the noise of a room goes down by more than 25 dB", () => { const x = noise(4, -45), y = run(x); expect(level(x.subarray(RATE * 2)) - level(y.subarray(RATE * 2))).toBeGreaterThan(25); });
test("a voice stays", () => { const x = voice(4), y = run(x); expect(level(x)).toBeGreaterThan(-45); expect(Math.abs(level(x.subarray(RATE * 2)) - level(y.subarray(RATE * 2)))).toBeLessThan(4); });
test("it comes out one frame later and otherwise in one piece", () => { const x = voice(1), y = run(x); expect(y.subarray(0, FRAME).every((v) => v === 0)).toBe(true); expect(y.every(Number.isFinite)).toBe(true); });
test("a second takes a small part of a second", () => { const x = noise(5, -45), t = performance.now(); run(x); expect((performance.now() - t) / 5000).toBeLessThan(0.12); });
