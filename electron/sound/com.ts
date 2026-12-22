// Just enough of Windows' COM to talk to its sound system, without a helper program: a COM object is a pointer to a
// table of functions, and each call below names its place in that table.
import { createRequire } from "node:module";
import { guid } from "./formats.ts";

type Koffi = typeof import("koffi");
export type Ptr = bigint;
let koffi: Koffi, ole: Record<"init" | "create" | "free" | "clear", (...a: unknown[]) => unknown>;

/** Loaded only when a sound screen is opened. */
export function startCom(): void {
  if (koffi) return;
  koffi = createRequire(import.meta.url)("koffi") as Koffi;
  const lib = koffi.load("ole32.dll");
  ole = {
    init: lib.func("CoInitializeEx", "int", ["void *", "uint"]),
    create: lib.func("CoCreateInstance", "int", ["void *", "void *", "uint", "void *", "void *"]),
    free: lib.func("CoTaskMemFree", "void", ["void *"]),
    clear: lib.func("PropVariantClear", "int", ["void *"]),
  };
  ole.init(null, 2); // Electron has done this already, for its window; asking again is allowed
}

const protos = new Map<string, unknown>();
/** `sig`: one letter per argument. p pointer or bytes, w text, u whole number, f fraction. */
const TYPES: Record<string, string> = { p: "void *", w: "str16", u: "uint", f: "float" };
function proto(sig: string) {
  let p = protos.get(sig);
  if (!p) protos.set(sig, p = koffi.proto(`Com_${sig || "none"}`, "int", ["void *", ...[...sig].map((c) => TYPES[c])]));
  return p as never;
}
const at = (base: Ptr, offset: number): Ptr => koffi.decode(base, offset, "void *") as Ptr;

export class ComError extends Error {
  readonly code: number;
  constructor(code: number, what: string) { super(`Windows refused: ${what} (0x${(code >>> 0).toString(16)}).`); this.code = code; }
}

/** Calls function `index` of a COM object; returns Windows' answer code. */
export const tryCall = (obj: Ptr, index: number, sig: string, ...args: unknown[]): number => koffi.call(at(at(obj, 0), index * 8), proto(sig), obj, ...args) as number;
export function call(obj: Ptr, index: number, sig: string, what: string, ...args: unknown[]): void {
  const code = tryCall(obj, index, sig, ...args);
  if (code < 0) throw new ComError(code, what);
}
export const release = (obj: Ptr | null) => { if (obj) tryCall(obj, 2, ""); };
/** Runs `use` with an object and lets go of it afterwards, whatever happens. */
export function using<T>(obj: Ptr, use: (obj: Ptr) => T): T { try { return use(obj); } finally { release(obj); } }

export function outPtr(run: (slot: Buffer) => void): Ptr { const slot = Buffer.alloc(8); run(slot); return slot.readBigUInt64LE(); }
export function outU32(run: (slot: Buffer) => void): number { const slot = Buffer.alloc(4); run(slot); return slot.readUInt32LE(); }
export function outF32(run: (slot: Buffer) => void): number { const slot = Buffer.alloc(4); run(slot); return slot.readFloatLE(); }

export function create(clsid: string, iid: string, what: string): Ptr {
  return outPtr((slot) => { const code = ole.create(guid(clsid), null, 23, guid(iid), slot) as number; if (code < 0) throw new ComError(code, what); });
}
export const bytesAt = (ptr: Ptr, length: number): Buffer => Buffer.from(koffi.decode(ptr, koffi.array("uint8_t", length)) as Uint8Array);
export const textAt = (ptr: Ptr): string => koffi.decode(ptr, "char16_t", -1) as string;
export const free = (ptr: Ptr) => { if (ptr) ole.free(ptr); };

/** A PROPVARIANT: what kind of value it is, then the value or where it lies. */
export type Prop = string | number | boolean | Buffer | null;
export function readProp(fill: (slot: Buffer) => number): Prop {
  const slot = Buffer.alloc(24);
  if (fill(slot) < 0) return null;
  try {
    switch (slot.readUInt16LE(0)) {
      case 2: return slot.readInt16LE(8);
      case 11: return slot.readInt16LE(8) !== 0;
      case 3: return slot.readInt32LE(8);
      case 19: return slot.readUInt32LE(8);
      case 31: return textAt(slot.readBigUInt64LE(8));
      case 65: return bytesAt(slot.readBigUInt64LE(16), slot.readUInt32LE(8));
      case 72: return bytesAt(slot.readBigUInt64LE(8), 16);
      default: return null;
    }
  } finally { ole.clear(slot); }
}
export function writtenProp(value: number | boolean): Buffer {
  const slot = Buffer.alloc(24);
  if (typeof value === "boolean") { slot.writeUInt16LE(11, 0); slot.writeInt16LE(value ? -1 : 0, 8); } else { slot.writeUInt16LE(19, 0); slot.writeUInt32LE(value, 8); }
  return slot;
}
