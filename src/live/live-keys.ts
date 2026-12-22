import { TRAVEL_MM, type KeyDepth } from "./analog.ts";

export interface LiveKey { mm: number; actuated: boolean }

/** Which keys are down right now and how far. Nothing is recorded: only the present moment is kept. */
export class LiveKeys {
  private down = new Map<number, LiveKey>();
  private streaming = false;
  /** The key pressed most recently, still shown after it is released. */
  last: number | null = null;
  /** Raised by every change; the painter redraws when it moved. */
  version = 0;

  constructor(private readonly actuationOf: (matrix: number) => number) {}

  get(matrix: number) { return this.down.get(matrix); }
  keys() { return this.down.entries(); }
  /** True once real depth data arrived, so the hub can say whether travel is live or just on/off. */
  get analog() { return this.streaming; }

  /** A full snapshot from the analog stream: keys it leaves out are up. */
  frame(keys: readonly KeyDepth[]) {
    this.streaming = true;
    const before = this.down;
    this.down = new Map(keys.map((k) => [k.matrix, { mm: k.mm, actuated: k.actuated ?? k.mm >= this.actuationOf(k.matrix) }]));
    for (const k of keys) if (!before.has(k.matrix)) this.last = k.matrix;
    this.version++;
  }

  /** An ordinary key event, for boards without a depth stream. */
  digital(matrix: number, pressed: boolean) {
    if (this.streaming) return;
    if (pressed) { this.down.set(matrix, { mm: TRAVEL_MM, actuated: true }); this.last = matrix; } else this.down.delete(matrix);
    this.version++;
  }

  reset() { this.down.clear(); this.version++; }
  /** The stream closed: ordinary key events count again. */
  streamLost() { this.streaming = false; this.reset(); }
}
