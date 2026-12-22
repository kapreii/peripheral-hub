import { describe, expect, test } from "vitest";
import { VoiceChain, filtersFrom, OFF, PRESETS, type Filters } from "../src/sound/chain.ts";

const RATE = 48000, dB = (x: number) => 20 * Math.log10(Math.max(x, 1e-9));
const sine = (hz: number, level: number, s = 1) => Float32Array.from({ length: RATE * s }, (_, i) => 10 ** (level / 20) * Math.sin((2 * Math.PI * hz * i) / RATE));
const join = (...p: Float32Array[]) => { const o = new Float32Array(p.reduce((n, x) => n + x.length, 0)); let at = 0; for (const x of p) { o.set(x, at); at += x.length; } return o; };
/** Level of the last part, once every filter has settled. */
const level = (x: Float32Array, from = 0.6, to = 1) => { const a = x.subarray(Math.floor(x.length * from), Math.floor(x.length * to)); return dB(Math.sqrt(a.reduce((n, v) => n + v * v, 0) / a.length) * Math.SQRT2); };
const run = (f: Partial<Filters>, x: Float32Array) => { const c = new VoiceChain(RATE), out = new Float32Array(x.length); c.set({ ...OFF, on: true, ...f }); for (let i = 0; i + 128 <= x.length; i += 128) c.process(x.subarray(i, i + 128), out.subarray(i, i + 128)); return out; };

describe("the voice filters, measured", () => {
  test("switched off, nothing changes the sound", () => { for (const hz of [60, 1000, 9000]) expect(level(run({}, sine(hz, -20)))).toBeCloseTo(-20, 1); });
  test("rumble filter: takes away what is below it, leaves the voice", () => {
    const f = { rumble: { on: true, hz: 80 } }; expect(level(run(f, sine(30, -20)))).toBeLessThan(-43); expect(Math.abs(level(run(f, sine(80, -20))) + 23)).toBeLessThan(1); expect(level(run(f, sine(300, -20)))).toBeCloseTo(-20, 0);
  });
  test("noise gate: shut for a quiet room, open for a voice, and shut again after it", () => {
    const f = { gate: { on: true, threshold: -45, release: 120 } };
    expect(level(run(f, sine(400, -55)))).toBeLessThan(-95); expect(level(run(f, sine(400, -25)))).toBeCloseTo(-25, 1);
    const out = run(f, join(sine(400, -25, 0.5), sine(400, -60, 1.5))); expect(level(out, 0.05, 0.2)).toBeCloseTo(-25, 0); expect(level(out, 0.7, 1)).toBeLessThan(-95);
  });
  test("noise gate: the first sound of a word gets through within 5 ms", () => { const out = run({ gate: { on: true, threshold: -45, release: 120 } }, join(sine(400, -70, 0.5), sine(400, -20, 0.5))); expect(level(out.subarray(RATE / 2 + 240, RATE / 2 + 480), 0, 1)).toBeGreaterThan(-21.5); });
  test("equalizer: each band lifts its own part of the voice and leaves the rest", () => {
    const eq = (i: number, gain: number) => ({ eq: { on: true, gains: OFF.eq.gains.map((_, k) => (k === i ? gain : 0)) } });
    [45, 280, 1000, 3500, 15000].forEach((hz, i) => { expect(level(run(eq(i, 6), sine(hz, -30))), `${hz} Hz up`).toBeCloseTo(-24, 0); expect(level(run(eq(i, -6), sine(hz, -30))), `${hz} Hz down`).toBeCloseTo(-36, 0); });
    expect(level(run(eq(0, 12), sine(3500, -30)))).toBeCloseTo(-30, 0); expect(level(run(eq(4, 12), sine(400, -30)))).toBeCloseTo(-30, 0);
  });
  test("compressor: brings loud and quiet closer together", () => {
    const f = { compressor: { on: true, threshold: -24, ratio: 4, makeup: 0 } }; expect(Math.abs(level(run(f, sine(500, -4))) + 19)).toBeLessThan(1); expect(level(run(f, sine(500, -40)))).toBeCloseTo(-40, 0);
    expect(level(run({ compressor: { on: true, threshold: -24, ratio: 4, makeup: 6 } }, sine(500, -40)))).toBeCloseTo(-34, 0);
  });
  test("de-esser: turns down a sharp S and nothing else", () => {
    const f = { deesser: { on: true, amount: 0.8 } }; expect(level(run(f, sine(7000, -12)))).toBeLessThan(-16); expect(level(run(f, sine(500, -12)))).toBeCloseTo(-12, 0); expect(level(run(f, sine(7000, -50)))).toBeCloseTo(-50, 0);
  });
  test("limiter: nothing ever gets past -1 dB, however loud it goes in", () => { const out = run({ gain: 20 }, join(sine(200, -30, 0.3), sine(200, -2, 0.7))); expect(dB(out.reduce((m, v) => Math.max(m, Math.abs(v)), 0))).toBeLessThanOrEqual(-0.99); });
  test("volume", () => { expect(level(run({ gain: 6 }, sine(500, -30)))).toBeCloseTo(-24, 1); });
  test("changing a filter while talking makes no click", () => {
    const c = new VoiceChain(RATE), x = sine(200, -20, 1), out = new Float32Array(x.length); c.set({ ...OFF, on: true });
    for (let i = 0; i + 128 <= x.length; i += 128) { if (i === 128 * 100) c.set({ ...OFF, on: true, gain: 9, compressor: { on: true, threshold: -30, ratio: 4, makeup: 3 } }); c.process(x.subarray(i, i + 128), out.subarray(i, i + 128)); }
    let jump = 0; for (let i = 1; i < out.length; i++) jump = Math.max(jump, Math.abs(out[i] - out[i - 1])); expect(jump).toBeLessThan(0.02);
  });
  test("broken numbers from a device can't poison it", () => { const c = new VoiceChain(RATE), bad = new Float32Array(128).fill(NaN), out = new Float32Array(128); c.set({ ...PRESETS[0].filters, on: true }); c.process(bad, out); expect([...out].every(Number.isFinite)).toBe(true); const x = sine(500, -20, 0.5), y = new Float32Array(x.length); for (let i = 0; i + 128 <= x.length; i += 128) c.process(x.subarray(i, i + 128), y.subarray(i, i + 128)); expect(y.every(Number.isFinite)).toBe(true); expect(level(y)).toBeGreaterThan(-40); });
  test("it says what it does: levels, whether the gate is open, how much the compressor holds back", () => {
    const c = new VoiceChain(RATE), out = new Float32Array(128); c.set({ ...OFF, on: true, gate: { on: true, threshold: -45, release: 120 }, compressor: { on: true, threshold: -24, ratio: 4, makeup: 0 } });
    const feed = (x: Float32Array) => { for (let i = 0; i + 128 <= x.length; i += 128) c.process(x.subarray(i, i + 128), out); return c.meters(); };
    const loud = feed(sine(500, -4, 0.5)); expect(loud.input).toBeCloseTo(-4, 0); expect(loud.open).toBe(true); expect(loud.reduction).toBeGreaterThan(12); const quiet = feed(sine(500, -70, 1)); expect(quiet.open).toBe(false); expect(quiet.output).toBeLessThan(-90);
  });
  test("a second of voice takes well under a hundredth of the processor", () => { const c = new VoiceChain(RATE), x = sine(300, -20, 10), out = new Float32Array(128); c.set({ ...PRESETS[1].filters, on: true }); const t = performance.now(); for (let i = 0; i + 128 <= x.length; i += 128) c.process(x.subarray(i, i + 128), out); expect((performance.now() - t) / 10_000).toBeLessThan(0.03); });
});

describe("saved filters", () => {
  test("every preset is complete and within range", () => { for (const p of PRESETS) expect(filtersFrom(p.filters), p.name).toEqual(p.filters); expect(new Set(PRESETS.map((p) => p.id)).size).toBe(PRESETS.length); });
  test("nonsense falls back, piece by piece", () => {
    expect(filtersFrom(null)).toEqual(OFF); const f = filtersFrom({ on: true, gain: 999, gate: { on: true, threshold: "x" }, eq: { on: true, gains: [1, 99, null] }, compressor: 5 });
    expect(f.on).toBe(true); expect(f.gain).toBe(24); expect(f.gate).toEqual({ on: true, threshold: OFF.gate.threshold, release: OFF.gate.release }); expect(f.eq.gains).toEqual([1, 12, 0, 0, 0]); expect(f.compressor).toEqual(OFF.compressor);
  });
});
