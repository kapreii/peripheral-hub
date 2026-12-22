// The microphone filters: plain arithmetic on samples, so each one can be measured in a test. The same code runs live
// (worklet.ts) and for the recorded before-and-after comparison.

export interface Filters {
  on: boolean;
  /** Removes steady noise such as fans and keys with a small trained network (worklet.ts). */ noise: { on: boolean };
  rumble: { on: boolean; hz: number };
  gate: { on: boolean; threshold: number; release: number };
  eq: { on: boolean; gains: number[] };
  deesser: { on: boolean; amount: number };
  compressor: { on: boolean; threshold: number; ratio: number; makeup: number };
  /** Decibels added at the end. */ gain: number;
}
export const BANDS: readonly { hz: number; name: string; about: string; kind: "low" | "peak" | "high" }[] = [
  { hz: 120, name: "Bass", about: "Fullness", kind: "low" }, { hz: 280, name: "Low mids", about: "Warm or muddy", kind: "peak" }, { hz: 1000, name: "Mids", about: "Body", kind: "peak" },
  { hz: 3500, name: "Presence", about: "How clear words are", kind: "peak" }, { hz: 9000, name: "Air", about: "Brightness", kind: "high" },
];
export const OFF: Filters = { on: false, noise: { on: false }, rumble: { on: false, hz: 80 }, gate: { on: false, threshold: -45, release: 150 }, eq: { on: false, gains: [0, 0, 0, 0, 0] }, deesser: { on: false, amount: 0.5 }, compressor: { on: false, threshold: -22, ratio: 3, makeup: 4 }, gain: 0 };
const preset = (f: Partial<Filters>): Filters => ({ ...OFF, on: true, ...f });
export const PRESETS: readonly { id: string; name: string; about: string; filters: Filters }[] = [
  { id: "natural", name: "Natural", about: "Only takes away rumble and evens out your voice a little.", filters: preset({ rumble: { on: true, hz: 80 }, compressor: { on: true, threshold: -20, ratio: 2, makeup: 2 } }) },
  { id: "stream", name: "Streaming", about: "Clear and even, with keys and fans removed.", filters: preset({ noise: { on: true }, rumble: { on: true, hz: 85 }, gate: { on: true, threshold: -50, release: 200 }, eq: { on: true, gains: [1, -2, 0, 2.5, 1.5] }, deesser: { on: true, amount: 0.4 }, compressor: { on: true, threshold: -24, ratio: 3.5, makeup: 5 } }) },
  { id: "radio", name: "Radio voice", about: "Deep, close and loud.", filters: preset({ noise: { on: true }, rumble: { on: true, hz: 70 }, gate: { on: true, threshold: -48, release: 180 }, eq: { on: true, gains: [4, -3, 0, 3, 2] }, deesser: { on: true, amount: 0.6 }, compressor: { on: true, threshold: -28, ratio: 5, makeup: 8 } }) },
  { id: "loud-room", name: "Noisy room", about: "Cuts hard between words. Best close to the mic.", filters: preset({ noise: { on: true }, rumble: { on: true, hz: 110 }, gate: { on: true, threshold: -40, release: 120 }, eq: { on: true, gains: [-2, -2, 0, 2, 0] }, compressor: { on: true, threshold: -22, ratio: 3, makeup: 4 } }) },
];
export const RANGES = { rumble: [40, 200], threshold: [-70, -20], release: [50, 600], band: [-12, 12], amount: [0, 1], compressor: [-50, -5], ratio: [1, 10], makeup: [0, 18], gain: [-12, 24] } as const;

/** Takes over every valid choice; a bad one falls back alone. */
export function filtersFrom(raw: unknown): Filters {
  const o = (v: unknown) => (typeof v === "object" && v !== null ? v as Record<string, unknown> : {}), r = o(raw);
  const num = (v: unknown, or: number, [lo, hi]: readonly [number, number]) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or), yes = (v: unknown) => v === true;
  const g = o(r.gate), c = o(r.compressor), d = o(r.deesser), q = o(r.eq), u = o(r.rumble), gains = Array.isArray(q.gains) ? q.gains : [];
  return { on: yes(r.on), noise: { on: yes(o(r.noise).on) }, rumble: { on: yes(u.on), hz: num(u.hz, OFF.rumble.hz, RANGES.rumble) }, gate: { on: yes(g.on), threshold: num(g.threshold, OFF.gate.threshold, RANGES.threshold), release: num(g.release, OFF.gate.release, RANGES.release) },
    eq: { on: yes(q.on), gains: BANDS.map((_, i) => num(gains[i], 0, RANGES.band)) }, deesser: { on: yes(d.on), amount: num(d.amount, OFF.deesser.amount, RANGES.amount) },
    compressor: { on: yes(c.on), threshold: num(c.threshold, OFF.compressor.threshold, RANGES.compressor), ratio: num(c.ratio, OFF.compressor.ratio, RANGES.ratio), makeup: num(c.makeup, OFF.compressor.makeup, RANGES.makeup) }, gain: num(r.gain, 0, RANGES.gain) };
}

/** One second-order filter (Audio EQ Cookbook, W3C). */
class Biquad {
  private b0 = 1; private b1 = 0; private b2 = 0; private a1 = 0; private a2 = 0; private z1 = 0; private z2 = 0;
  constructor(private readonly rate: number) {}
  tune(kind: "pass-high" | "band" | "low" | "high" | "peak", hz: number, gain = 0, q = Math.SQRT1_2) {
    const w = (2 * Math.PI * Math.min(hz, this.rate * 0.45)) / this.rate, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q), A = 10 ** (gain / 40), r = 2 * Math.sqrt(A) * al;
    const [b0, b1, b2, a0, a1, a2] = kind === "pass-high" ? [(1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + al, -2 * c, 1 - al]
      : kind === "band" ? [al, 0, -al, 1 + al, -2 * c, 1 - al]
      : kind === "peak" ? [1 + al * A, -2 * c, 1 - al * A, 1 + al / A, -2 * c, 1 - al / A]
      : kind === "low" ? [A * (A + 1 - (A - 1) * c + r), 2 * A * (A - 1 - (A + 1) * c), A * (A + 1 - (A - 1) * c - r), A + 1 + (A - 1) * c + r, -2 * (A - 1 + (A + 1) * c), A + 1 + (A - 1) * c - r]
      : [A * (A + 1 + (A - 1) * c + r), -2 * A * (A - 1 + (A + 1) * c), A * (A + 1 + (A - 1) * c - r), A + 1 - (A - 1) * c + r, 2 * (A - 1 - (A + 1) * c), A + 1 - (A - 1) * c - r];
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
  }
  run(x: number): number { const y = this.b0 * x + this.z1; this.z1 = this.b1 * x - this.a1 * y + this.z2; this.z2 = this.b2 * x - this.a2 * y; return y; }
}

const dB = (x: number) => (x > 1e-6 ? 20 * Math.log10(x) : -120), lin = (d: number) => 10 ** (d / 20);
const CEILING = lin(-1), AHEAD = 96; // the limiter looks 2 ms ahead

export interface Meters { input: number; output: number; open: boolean; reduction: number }
export class VoiceChain {
  private f: Filters = OFF;
  private readonly rumble: Biquad[]; private readonly eq: Biquad[]; private readonly ess: Biquad;
  private readonly slow: (ms: number) => number;
  private gateEnv = 0; private gateHold = 0; private gate = 1; private comp = 0; private essEnv = 0; private essCut = 1; private gain = 1; private makeup = 1;
  private readonly late = new Float32Array(AHEAD); private at = 0; private limit = 1;
  private inPeak = 0; private outPeak = 0; private cut = 0;
  constructor(private readonly rate: number) {
    this.rumble = [new Biquad(rate), new Biquad(rate)]; this.eq = BANDS.map(() => new Biquad(rate)); this.ess = new Biquad(rate);
    this.slow = (ms) => Math.exp(-1 / ((ms / 1000) * rate)); this.set(OFF);
  }
  set(f: Filters) {
    this.f = f;
    this.rumble[0].tune("pass-high", f.rumble.hz); this.rumble[1].tune("pass-high", f.rumble.hz * 0.6, 0, 0.9);
    BANDS.forEach((b, i) => this.eq[i].tune(b.kind, b.hz, f.eq.gains[i], b.kind === "peak" ? 0.9 : Math.SQRT1_2));
    this.ess.tune("band", 7000, 0, 1.1);
  }
  process(input: Float32Array, output: Float32Array) {
    const f = this.f, glide = this.slow(8), fast = this.slow(1), gateUp = this.slow(1), gateDown = this.slow(f.gate.release / 3), held = this.rate * 0.09, essUp = this.slow(1), essDown = this.slow(40), down = this.slow(120), back = this.slow(60);
    const openAt = lin(f.gate.threshold), closeAt = lin(f.gate.threshold - 4), wantGain = f.on ? lin(f.gain) : 1, wantMakeup = f.on && f.compressor.on ? lin(f.compressor.makeup) : 1;
    let inPeak = 0, outPeak = 0, cut = 0;
    for (let i = 0; i < input.length; i++) {
      let x = input[i]; if (!(x > -8 && x < 8)) x = 0; // also catches NaN
      const a = Math.abs(x); if (a > inPeak) inPeak = a;
      if (f.on) {
        if (f.rumble.on) x = this.rumble[1].run(this.rumble[0].run(x));
        const level = Math.abs(x); this.gateEnv = level > this.gateEnv ? level : this.gateEnv * this.slow20 + level * (1 - this.slow20);
        if (this.gateEnv > openAt) this.gateHold = held; else if (this.gateEnv < closeAt && this.gateHold > 0) this.gateHold--;
        const want = !f.gate.on || this.gateHold > 0 ? 1 : 0, k = want ? gateUp : gateDown; this.gate = want + (this.gate - want) * k; if (this.gate < 1e-6) this.gate = 0; x *= this.gate;
        if (f.eq.on) for (const b of this.eq) x = b.run(x);
        if (f.deesser.on) {
          const s = this.ess.run(x), e = Math.abs(s); this.essEnv = e + (this.essEnv - e) * (e > this.essEnv ? essUp : essDown);
          const over = dB(this.essEnv) + 34, wantCut = over > 0 ? lin(-Math.min(over * 0.7, 14) * f.deesser.amount) : 1; this.essCut = wantCut + (this.essCut - wantCut) * fast; x -= s * (1 - this.essCut);
        }
        const c = f.compressor; let reduce = 0;
        if (c.on) { const over = dB(Math.abs(x)) - c.threshold, slope = 1 - 1 / c.ratio; reduce = over <= -3 ? 0 : over >= 3 ? over * slope : ((over + 3) ** 2 / 12) * slope; }
        this.comp = reduce + (this.comp - reduce) * (reduce > this.comp ? this.peakUp : down); if (this.comp > cut) cut = this.comp; if (this.comp > 0.01) x *= lin(-this.comp);
      }
      this.gain = wantGain + (this.gain - wantGain) * glide; this.makeup = wantMakeup + (this.makeup - wantMakeup) * glide; x *= this.gain * this.makeup;
      if (f.on) { // limiter: turned down before the peak arrives
        const need = Math.abs(x) > CEILING ? CEILING / Math.abs(x) : 1, out = this.late[this.at]; this.late[this.at] = x; this.at = (this.at + 1) % AHEAD;
        this.limit = need < this.limit ? need : 1 + (this.limit - 1) * back; x = out * this.limit; if (x > CEILING) x = CEILING; else if (x < -CEILING) x = -CEILING;
      }
      output[i] = x; const o = Math.abs(x); if (o > outPeak) outPeak = o;
    }
    this.inPeak = Math.max(inPeak, this.inPeak * 0.94); this.outPeak = Math.max(outPeak, this.outPeak * 0.94); this.cut = Math.max(cut, this.cut * 0.94);
  }
  private get slow20() { return this.k20 ??= this.slow(12); } private k20?: number;
  private get peakUp() { return this.kUp ??= this.slow(4); } private kUp?: number;
  meters(): Meters { return { input: dB(this.inPeak), output: dB(this.outPeak), open: !this.f.gate.on || this.gateHold > 0, reduction: this.cut }; }
}
