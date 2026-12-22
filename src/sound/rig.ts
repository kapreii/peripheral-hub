// Connects a microphone, the filters and a place to send them to. Used by the sound screen for the live level and the
// test recording, and by the helper page (src/engine.ts) that keeps the filters running in the tray.
import wasm from "../../node_modules/@sapphi-red/web-noise-suppressor/dist/rnnoise_simd.wasm?url&inline";
import worklet from "./worklet.ts?worker&url";
import { VoiceChain, type Filters, type Meters } from "./chain.ts";
import { Denoiser } from "./denoise.ts";

let compiled: Promise<WebAssembly.Module> | null = null;
/** The noise network travels inside the program's own code, so nothing has to be loaded from anywhere. */
const noiseModule = () => (compiled ??= WebAssembly.compile(Uint8Array.from(atob(wasm.slice(wasm.indexOf(",") + 1)), (c) => c.charCodeAt(0))));

export interface End { part: string; device: string }
/** Windows and Chromium number devices differently; the name Windows shows, "Microphone (Yeti Stereo Microphone)", is the same in both. */
export async function browserId(kind: "audioinput" | "audiooutput", end: End): Promise<string | null> {
  const name = `${end.part} (${end.device})`, all = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === kind && !["default", "communications"].includes(d.deviceId));
  return (all.find((d) => d.label === name) ?? all.find((d) => d.label.startsWith(name)))?.deviceId ?? null;
}
const plain = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };

export interface RigOptions { mic: End; /** null: nowhere, only the levels are wanted. */ out: End | null; filters: Filters; onMeters?: (m: Meters) => void; onEnd?: (why: string) => void }
export class Rig {
  private constructor(private readonly stream: MediaStream, private readonly ctx: AudioContext, private readonly node: AudioWorkletNode) {}
  private raw: Float32Array[] | null = null;

  static async start({ mic, out, filters, onMeters, onEnd }: RigOptions): Promise<Rig> {
    const id = await browserId("audioinput", mic); if (!id) throw new Error(`"${mic.part} (${mic.device})" isn't plugged in, or Windows doesn't let programs use the microphone (Windows Settings > Privacy & security > Microphone).`);
    const sink = out && await browserId("audiooutput", out); if (out && !sink) throw new Error(`"${out.part} (${out.device})" is not there any more. Choose another place for the filtered voice.`);
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: id }, ...plain } }).catch((e: Error) => { throw new Error(e.name === "NotAllowedError" ? "Windows doesn't let programs use the microphone. Turn it on in Windows Settings > Privacy & security > Microphone." : "Another program holds the microphone for itself. Close it and try again."); });
    let ctx: AudioContext | null = null;
    try {
      ctx = new AudioContext({ sampleRate: 48000, latencyHint: "interactive", sinkId: sink ?? { type: "none" } } as AudioContextOptions);
      const [module] = await Promise.all([noiseModule(), ctx.audioWorklet.addModule(worklet)]);
      const node = new AudioWorkletNode(ctx, "voice", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: { noise: module, filters } });
      ctx.createMediaStreamSource(stream).connect(node).connect(ctx.destination); await ctx.resume();
      const rig = new Rig(stream, ctx, node);
      node.port.onmessage = ({ data }) => { if (data.meters) onMeters?.(data.meters); if (data.raw) rig.raw?.push(data.raw); };
      node.onprocessorerror = () => onEnd?.("The filters stopped unexpectedly.");
      stream.getAudioTracks()[0].addEventListener("ended", () => onEnd?.("The microphone was unplugged."));
      return rig;
    } catch (e) { stream.getTracks().forEach((t) => t.stop()); void ctx?.close(); throw e; }
  }
  set(filters: Filters) { this.node.port.postMessage({ filters }); }
  /** Records the microphone as it is, before any filter. */
  async record(seconds: number, onLeft: (left: number) => void): Promise<Float32Array> {
    this.raw = []; this.node.port.postMessage({ tap: true });
    for (let left = seconds; left > 0; left--) { onLeft(left); await new Promise((r) => setTimeout(r, 1000)); }
    this.node.port.postMessage({ tap: false }); const parts = this.raw; this.raw = null;
    const all = new Float32Array(parts.length * 4096); parts.forEach((p, i) => all.set(p, i * 4096)); return all;
  }
  async stop() { this.stream.getTracks().forEach((t) => t.stop()); this.node.port.onmessage = null; await this.ctx.close().catch(() => {}); }
}

/** The same recording with the filters on, worked out in one go by the code that also runs live. */
export async function filtered(raw: Float32Array, filters: Filters): Promise<Float32Array> {
  const chain = new VoiceChain(48000), out = new Float32Array(raw.length), noise = filters.noise.on ? new Denoiser(await noiseModule()) : null, x = new Float32Array(128);
  chain.set({ ...filters, on: true });
  for (let i = 0; i + 128 <= raw.length; i += 128) { x.set(raw.subarray(i, i + 128)); noise?.process(x, x); chain.process(x, out.subarray(i, i + 128)); }
  return out;
}

/** Plays a recording over and over and switches between plain and filtered without a gap, so the difference is easy to hear. */
export class Player {
  private constructor(private readonly ctx: AudioContext, private readonly plain: GainNode, private readonly done: GainNode, private readonly src: AudioBufferSourceNode[]) {}
  static async start(raw: Float32Array, better: Float32Array, out: End | null, withFilters: boolean): Promise<Player> {
    const sink = out && await browserId("audiooutput", out), ctx = new AudioContext({ sampleRate: 48000, ...(sink ? { sinkId: sink } : {}) } as AudioContextOptions);
    const [a, b] = [raw, better].map((x) => { const buffer = ctx.createBuffer(1, x.length, 48000); buffer.copyToChannel(x as Float32Array<ArrayBuffer>, 0); const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buffer; s.loop = true; s.connect(g).connect(ctx.destination); return { s, g }; });
    a.g.gain.value = withFilters ? 0 : 1; b.g.gain.value = withFilters ? 1 : 0; const t = ctx.currentTime + 0.05; a.s.start(t); b.s.start(t); await ctx.resume();
    return new Player(ctx, a.g, b.g, [a.s, b.s]);
  }
  use(withFilters: boolean) { const t = this.ctx.currentTime; for (const [g, v] of [[this.plain, withFilters ? 0 : 1], [this.done, withFilters ? 1 : 0]] as const) g.gain.setTargetAtTime(v, t, 0.012); }
  async stop() { this.src.forEach((s) => s.stop()); await this.ctx.close().catch(() => {}); }
}

/** A short soft tone on one side or both, to hear which earcup is which. */
export async function testTone(out: End, side: "left" | "right" | "both"): Promise<void> {
  const sink = await browserId("audiooutput", out); if (!sink) throw new Error("That device isn't there any more.");
  const ctx = new AudioContext({ sinkId: sink } as AudioContextOptions), pan = ctx.createStereoPanner(), g = ctx.createGain(), t = ctx.currentTime + 0.05;
  pan.pan.value = side === "left" ? -1 : side === "right" ? 1 : 0; g.connect(pan).connect(ctx.destination); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16, t + 0.03); g.gain.setValueAtTime(0.16, t + 0.6); g.gain.linearRampToValueAtTime(0, t + 0.75);
  for (const hz of [440, 554.4, 659.3]) { const o = ctx.createOscillator(); o.frequency.value = hz; const v = ctx.createGain(); v.gain.value = 0.4; o.connect(v).connect(g); o.start(t); o.stop(t + 0.8); }
  await new Promise((r) => setTimeout(r, 1000)); await ctx.close();
}
