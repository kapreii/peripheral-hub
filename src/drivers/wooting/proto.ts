// Minimal protobuf reader/patcher. It edits one field and copies every other byte as it was, so
// fields the hub does not know about (newer firmware) survive a write.

export interface ProtoField { field: number; wire: number; raw: Uint8Array; int?: number; bytes?: Uint8Array }

function readVarint(msg: Uint8Array, at: number): [number, number] {
  let value = 0, shift = 0;
  for (;;) {
    if (at >= msg.length) throw new Error("Truncated protobuf varint.");
    const byte = msg[at++];
    value += (byte & 0x7f) * 2 ** shift;
    if (!(byte & 0x80)) return [value, at];
    shift += 7;
    if (shift > 49) throw new Error("Protobuf varint too long.");
  }
}

export function varintBytes(value: number): number[] {
  const out: number[] = [];
  let v = value;
  do {
    let byte = v % 128;
    v = Math.floor(v / 128);
    if (v > 0) byte |= 0x80;
    out.push(byte);
  } while (v > 0);
  return out;
}

export function protoFields(msg: Uint8Array): ProtoField[] {
  const out: ProtoField[] = [];
  let at = 0;
  while (at < msg.length) {
    const start = at;
    const [tag, afterTag] = readVarint(msg, at);
    const field = Math.floor(tag / 8), wire = tag % 8;
    if (field < 1) throw new Error("Invalid protobuf tag.");
    at = afterTag;
    const entry: ProtoField = { field, wire, raw: msg };
    if (wire === 0) [entry.int, at] = readVarint(msg, at);
    else if (wire === 2) {
      const [len, afterLen] = readVarint(msg, at);
      if (afterLen + len > msg.length) throw new Error("Truncated protobuf field.");
      entry.bytes = msg.subarray(afterLen, afterLen + len);
      at = afterLen + len;
    } else if (wire === 1) at += 8;
    else if (wire === 5) at += 4;
    else throw new Error(`Unsupported protobuf wire type ${wire}.`);
    if (at > msg.length) throw new Error("Truncated protobuf field.");
    entry.raw = msg.subarray(start, at);
    out.push(entry);
  }
  return out;
}

export const getVarint = (msg: Uint8Array, field: number): number | null =>
  protoFields(msg).find((f) => f.field === field && f.wire === 0)?.int ?? null;
export const getBytes = (msg: Uint8Array, field: number): Uint8Array | null =>
  protoFields(msg).find((f) => f.field === field && f.wire === 2)?.bytes ?? null;

function replaceField(msg: Uint8Array, field: number, encoded: number[]): Uint8Array {
  const out: number[] = [];
  let done = false;
  for (const f of protoFields(msg)) {
    if (f.field === field) {
      if (!done) out.push(...encoded);
      done = true;
    } else out.push(...f.raw);
  }
  if (!done) out.push(...encoded);
  return Uint8Array.from(out);
}

export const setVarint = (msg: Uint8Array, field: number, value: number) =>
  replaceField(msg, field, [...varintBytes(field * 8), ...varintBytes(value)]);
export const setBytes = (msg: Uint8Array, field: number, value: Uint8Array) =>
  replaceField(msg, field, [...varintBytes(field * 8 + 2), ...varintBytes(value.length), ...value]);
