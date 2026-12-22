import { encodeWootingCommand } from "@openmouse/keyboard-protocol/wooting";

/**
 * Wooting remap layers, as written by Wootility's saveKeymapLayer (see
 * docs/wooting-protocol.md): output 0x14, body profiles.KeyMapping.
 */
export const KEYMAP_WRITE = 0x14;
export const KEYMAP_READ = 0x30;
const MAGIC = [0xd1, 0xda];
const REPORT_SIZES: readonly [number, number][] = [[1, 32], [2, 62], [3, 254], [4, 510], [5, 1022], [6, 2046]];

function varint(n: number): number[] {
  const out: number[] = [];
  do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; out.push(b); } while (n);
  return out;
}

/** KeyMapping { repeated MatrixBytesRow rows = 1 }, MatrixBytesRow { bytes values = 1 }. */
export function encodeKeyMapping(rows: readonly (readonly number[])[]): Uint8Array {
  const out: number[] = [];
  for (const row of rows) {
    const inner = [0x0a, ...varint(row.length), ...row];
    out.push(0x0a, ...varint(inner.length), ...inner);
  }
  return Uint8Array.from(out);
}

function readVarint(b: Uint8Array, at: number): [value: number, next: number] | null {
  let value = 0, shift = 0;
  for (let i = at; i < b.length && shift < 35; i++, shift += 7) {
    value += (b[i] & 0x7f) * 2 ** shift;
    if (!(b[i] & 0x80)) return [value, i + 1];
  }
  return null;
}

/** Inverse of encodeKeyMapping; null for anything that is not exactly that shape. */
export function decodeKeyMapping(body: Uint8Array): number[][] | null {
  const rows: number[][] = [];
  let at = 0;
  while (at < body.length) {
    if (body[at] !== 0x0a) return null;
    const len = readVarint(body, at + 1);
    if (!len || len[1] + len[0] > body.length) return null;
    const row = body.subarray(len[1], len[1] + len[0]);
    at = len[1] + len[0];
    if (row.length === 0) { rows.push([]); continue; }
    if (row[0] !== 0x0a) return null;
    const vlen = readVarint(row, 1);
    if (!vlen || vlen[1] + vlen[0] !== row.length) return null;
    rows.push([...row.subarray(vlen[1])]);
  }
  return rows;
}

interface ProfileOptions { save: boolean; profileIndex: number }
function flags({ save, profileIndex }: ProfileOptions): number {
  if (!Number.isInteger(profileIndex) || profileIndex < 0 || profileIndex > 0x1f) throw new RangeError("Profile index must be 0-31.");
  return (save ? 1 : 0) | (profileIndex << 1); // onboard namespace (bits 6-7 = 0)
}

function frame(header: number[], body: Uint8Array): { reportId: number; data: Uint8Array } {
  const total = header.length + 2 + body.length;
  const fit = REPORT_SIZES.find(([, size]) => total <= size);
  if (!fit) throw new RangeError("Message exceeds the largest output report.");
  const data = new Uint8Array(fit[1]);
  data.set([...header, body.length & 0xff, body.length >>> 8]);
  data.set(body, header.length + 2);
  return { reportId: fit[0], data };
}

/** Wootility St body type "profile": magic, command, flags, u16 length, body. */
export function frameProfileOutput(command: number, opts: ProfileOptions, body: Uint8Array) {
  return frame([...MAGIC, command, flags(opts)], body);
}

/** Body type "profileExtended": flags, param1 (layer), u16 additional, u16 length, body. */
export function keymapWritePacket(o: { layer: number; save: boolean; profileIndex: number; rows: readonly (readonly number[])[] }) {
  if (!Number.isInteger(o.layer) || o.layer < 0 || o.layer > 3) throw new RangeError("Layer must be 0-3.");
  return frame([...MAGIC, KEYMAP_WRITE, flags(o), o.layer, 0, 0], encodeKeyMapping(o.rows));
}

/** Feature command 0x30 data bytes (without report id) for one layer; profile omitted = active. */
export function keymapReadCommand(layer: number, profileIndex?: number): Uint8Array {
  const selector = profileIndex === undefined ? 0xffff : profileIndex & 0x1f;
  const buffer = encodeWootingCommand(KEYMAP_READ, 0, layer, selector >> 8, selector & 0xff, { multiReport: true });
  return buffer.subarray(1);
}
