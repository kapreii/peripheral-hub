// Runs the voice filters on the sound thread: noise removal first, then everything from chain.ts.
import { OFF, VoiceChain, type Filters } from "./chain.ts";
import { Denoiser } from "./denoise.ts";

declare const sampleRate: number;
declare function registerProcessor(name: string, processor: unknown): void;
declare class AudioWorkletProcessor { readonly port: MessagePort; constructor(options?: unknown); }

class Voice extends AudioWorkletProcessor {
  private f: Filters = OFF; private readonly chain = new VoiceChain(sampleRate); private quiet: Denoiser | null = null;
  private readonly mono = new Float32Array(128); private readonly out = new Float32Array(128); private n = 0; private tap: Float32Array[] | null = null;
  constructor(o: { processorOptions: { noise: WebAssembly.Module; filters: Filters } }) {
    super(o);
    if (sampleRate === 48000) this.quiet = new Denoiser(o.processorOptions.noise);
    this.use(o.processorOptions.filters);
    this.port.onmessage = ({ data }) => { if (data.filters) this.use(data.filters); if (data.tap !== undefined) this.tap = data.tap ? [] : null; };
  }
  private use(f: Filters) { this.f = f; this.chain.set(f); }
  process([input]: Float32Array[][], [output]: Float32Array[][]): boolean {
    const x = this.mono; x.fill(0);
    if (input?.length) for (const ch of input) for (let i = 0; i < 128; i++) x[i] += ch[i] / input.length;
    if (this.tap) { this.tap.push(x.slice()); if (this.tap.length === 32) { const b = new Float32Array(4096); this.tap.forEach((t, i) => b.set(t, i * 128)); this.port.postMessage({ raw: b }, [b.buffer]); this.tap = []; } }
    if (this.f.on && this.f.noise.on && this.quiet) this.quiet.process(x, x);
    this.chain.process(x, this.out);
    for (const ch of output) ch.set(this.out);
    if (++this.n % 24 === 0) this.port.postMessage({ meters: this.chain.meters() }); // about 16 times a second
    return true;
  }
}
registerProcessor("voice", Voice);
