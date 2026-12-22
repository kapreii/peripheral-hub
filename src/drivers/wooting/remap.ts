import { decodeKeyMapping, encodeKeyMapping, keymapWritePacket } from "./keymap.ts";
import { WOOTING_KEYS, WOOTING_NO_KEY } from "./keycodes.ts";
import { WOOTING_60HE_LAYOUT } from "./layout.ts";
import { CONFIRM_DELAYS } from "./ops.ts";

/** What the remap service needs from the keyboard: one layer read, one output write. */
export interface KeymapTransport {
  /** Body of feature 0x30 for one layer of this service's profile, or null if it did not answer. */
  readLayerBody(layer: number): Promise<Uint8Array | null>;
  sendOutput(packet: { reportId: number; data: Uint8Array }): Promise<void>;
  wait(ms: number): Promise<void>;
}

const ROWS = 6;
const COLS = 21;
const VALID_CODES = new Set<number>([WOOTING_NO_KEY, ...WOOTING_KEYS.map(([, code]) => code)]);
const FN_CODES = new Set(WOOTING_KEYS.filter(([name]) => /^Fn [123]$/.test(name)).map(([, code]) => code));
/** The same keys on every position. Positions a board leaves out of its reply hold no key. */
function sameKeys(a: number[][], b: number[][]): boolean {
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    if ((a[r]?.[c] ?? WOOTING_NO_KEY) !== (b[r]?.[c] ?? WOOTING_NO_KEY)) return false;
  }
  return true;
}
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * Remaps keys on the main and Fn layers. Every write is guarded: it happens only
 * when re-encoding the layer just read reproduces the board's bytes exactly, and
 * it is confirmed by reading the layer back.
 */
export class RemapService {
  constructor(private readonly transport: KeymapTransport, private readonly opts: { profileIndex: number }) {}

  /** One layer's bytes, asked for again when the board misses a request. */
  private async body(layer: number): Promise<Uint8Array | null> {
    for (let i = 0; i < 3; i++) {
      if (i) await this.transport.wait(40 * i);
      const body = await this.transport.readLayerBody(layer);
      if (body) return body;
    }
    return null;
  }

  async readLayers(count: number): Promise<(number[][] | null)[]> {
    const out: (number[][] | null)[] = [];
    for (let layer = 0; layer < count; layer++) {
      const body = await this.body(layer);
      out.push(body ? decodeKeyMapping(body) : null);
    }
    return out;
  }

  /** Reads a layer and proves the hub understands its exact bytes. */
  private async verifiedLayer(layer: number): Promise<number[][]> {
    const body = await this.body(layer);
    const rows = body ? decodeKeyMapping(body) : null;
    if (!body || !rows || !same(encodeKeyMapping(rows), body)) {
      throw new Error(`Could not verify layer ${layer}'s format on this keyboard, so the hub will not write to it.`);
    }
    return rows;
  }

  private async write(layer: number, rows: number[][]): Promise<void> {
    await this.transport.sendOutput(keymapWritePacket({ layer, save: true, profileIndex: this.opts.profileIndex, rows }));
    for (const ms of CONFIRM_DELAYS) { // some boards accept a write before a read shows it
      if (ms) await this.transport.wait(ms);
      const body = await this.transport.readLayerBody(layer);
      const back = body && decodeKeyMapping(body);
      if (back && sameKeys(back, rows)) return;
    }
    throw new Error(`The keyboard kept its old ${layer === 0 ? "main layer" : `Fn layer ${layer}`} instead of the new mapping.`);
  }

  async setKey(layer: number, matrix: number, code: number): Promise<void> {
    if (!VALID_CODES.has(code)) throw new Error(`${code} is not a Wooting key code.`);
    const row = matrix >> 5, col = matrix & 31;
    if (row >= ROWS || col >= COLS) throw new Error(`Matrix position ${matrix} is outside the keyboard.`);

    const rows = (await this.verifiedLayer(layer)).map((r) => [...r]);
    // An empty Fn layer is written as a full grid of "no key".
    while (rows.length < ROWS) rows.push([]);
    for (const r of rows) while (r.length < COLS) r.push(WOOTING_NO_KEY);
    if (rows[row][col] === code) return; // nothing to change, so nothing is written
    rows[row][col] = code;

    if (layer === 0 && !rows.some((r) => r.some((c) => FN_CODES.has(c)))) {
      const fnLayers = (await this.readLayers(4)).slice(1);
      if (fnLayers.some((l) => l?.some((r) => r.some((c) => c !== WOOTING_NO_KEY)))) {
        throw new Error("At least one main-layer key must stay an Fn key while an Fn layer has bindings, or those bindings become unreachable.");
      }
    }
    await this.write(layer, rows);
  }

  /** Puts every key on the main layer back to what it sends out of the box. */
  async restoreDefaultMain(): Promise<void> {
    const rows = (await this.verifiedLayer(0)).map((r) => [...r]);
    while (rows.length < ROWS) rows.push([]);
    for (const r of rows) while (r.length < COLS) r.push(WOOTING_NO_KEY);
    for (const k of WOOTING_60HE_LAYOUT.flat()) rows[k.matrix >> 5][k.matrix & 31] = k.defaultCode;
    await this.write(0, rows);
  }
}
