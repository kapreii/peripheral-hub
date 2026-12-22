// Noise removal with RNNoise (Xiph.Org, BSD-3-Clause; WebAssembly build by Shiguredo, Apache-2.0), a small network trained
// to tell voices from fans, keys and hiss. It works on 10 ms pieces, so the sound comes out 10 ms later.
export const FRAME = 480;
const SCALE = 32768; // it expects 16-bit numbers

interface Exports { memory: WebAssembly.Memory; malloc(n: number): number; rnnoise_create(model: number): number; rnnoise_process_frame(state: number, out: number, input: number): number; __wasm_call_ctors(): void }
export class Denoiser {
  private readonly x: Exports; private readonly state: number; private readonly at: number;
  private readonly fill = new Float32Array(FRAME); private readonly done = new Float32Array(FRAME); private n = 0;
  /** How sure it is that someone speaks, 0 to 1. */ voice = 0;
  constructor(module: WebAssembly.Module) {
    let memory: WebAssembly.Memory;
    const env = { emscripten_memcpy_big: (to: number, from: number, n: number) => { new Uint8Array(memory.buffer).copyWithin(to, from, from + n); }, emscripten_resize_heap: () => 0, __assert_fail: () => { throw new Error("The noise filter stopped."); } };
    this.x = new WebAssembly.Instance(module, { env }).exports as unknown as Exports; memory = this.x.memory;
    this.x.__wasm_call_ctors(); this.state = this.x.rnnoise_create(0); this.at = this.x.malloc(FRAME * 4);
    if (!this.state || !this.at) throw new Error("The noise filter could not start.");
  }
  process(input: Float32Array, output: Float32Array) {
    for (let i = 0; i < input.length; i++) {
      output[i] = this.done[this.n]; const v = input[i]; this.fill[this.n] = v > -8 && v < 8 ? v : 0;
      if (++this.n < FRAME) continue;
      this.n = 0; const heap = new Float32Array(this.x.memory.buffer, this.at, FRAME);
      for (let k = 0; k < FRAME; k++) heap[k] = this.fill[k] * SCALE;
      this.voice = this.x.rnnoise_process_frame(this.state, this.at, this.at);
      for (let k = 0; k < FRAME; k++) this.done[k] = heap[k] / SCALE;
    }
  }
}
