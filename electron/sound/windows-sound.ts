// Microphones, headsets, speakers and audio interfaces, through the same settings Windows' own sound pages change. Works
// for every brand, because Windows runs them all the same way.
import { bytesAt, call, create, free, outF32, outPtr, outU32, readProp, release, startCom, textAt, tryCall, using, writtenProp, type Prop, type Ptr } from "./com.ts";
import { guid, guidText, readFormat, usbOf, writeFormat, type SoundFormat } from "./formats.ts";

export type Flow = "out" | "in";
export type SoundKind = "microphone" | "headset" | "headphones" | "speakers" | "line" | "digital" | "other";
export interface SoundDevice {
  id: string; flow: Flow;
  /** "Yeti Stereo Microphone" */ device: string;
  /** "Microphone": what this end of it is called. */ part: string;
  kind: SoundKind;
  /** The same for everything that sits in one housing. */ container: string | null;
  usb: { vendorId: number; productId: number } | null;
  volume: number; db: number; minDb: number; maxDb: number; muted: boolean;
  /** Volume of each channel, 0 to 1. */ channels: number[];
  format: SoundFormat | null;
  /** Used unless a program picks another one, and the same for calls. */ isDefault: boolean; isDefaultForCalls: boolean;
  /** Windows' own processing. null: this device has none. */ enhancements: boolean | null;
}

const ENUMERATOR = ["{BCDE0395-E52F-467C-8E3D-C4579291692E}", "{A95664D2-9614-4F35-A746-DE8DB63617E6}"] as const;
const POLICY = ["{870AF99C-171D-4F9E-AF0D-E63DF40C2BC9}", "{F8679F50-850A-41CF-9C72-430F290290C8}"] as const;
const VOLUME = guid("{5CDF2C82-841E-4546-9722-0CF74078229A}"), CLIENT = guid("{1CB9AD4C-DBFA-4C32-B178-C2F568A703B2}");
const key = (id: string, n: number) => { const b = Buffer.alloc(20); guid(id).copy(b); b.writeUInt32LE(n, 16); return b; };
const KEY = {
  part: key("{A45C254E-DF1C-4EFD-8020-67D146A850E0}", 2), device: key("{026E516E-B814-414B-83CD-856D6FEF4822}", 2),
  container: key("{8C7ED206-3F8A-4827-B3AB-AE9E1FAEFC6C}", 2), path: key("{B3F8FA53-0004-438E-9003-51A46E139BFC}", 2),
  form: key("{1DA5D803-D492-4EDD-8C23-E0C0FFEE7F0E}", 0), noEffects: key("{1DA5D803-D492-4EDD-8C23-E0C0FFEE7F0E}", 5),
  format: key("{F19F064D-082C-4E27-BC73-6882A1BB8E4C}", 0),
};
/** EndpointFormFactor, as Windows numbers it. */
const KINDS: SoundKind[] = ["other", "speakers", "line", "headphones", "microphone", "headset", "other", "digital", "digital", "digital"];
const ACTIVE = 1, FLOWS: Flow[] = ["out", "in"];

const enumerator = <T>(use: (e: Ptr) => T): T => { startCom(); return using(create(ENUMERATOR[0], ENUMERATOR[1], "opening the list of sound devices"), use); };
const policy = <T>(use: (p: Ptr) => T): T => { startCom(); return using(create(POLICY[0], POLICY[1], "opening the sound settings"), use); };
const idOf = (device: Ptr): string => { const p = outPtr((s) => call(device, 5, "p", "reading a device's id", s)); try { return textAt(p); } finally { free(p); } };
const activate = (device: Ptr, iid: Buffer, what: string): Ptr => outPtr((s) => call(device, 3, "pupp", what, iid, 23, null, s));
const withDevice = <T>(id: string, use: (d: Ptr) => T): T => enumerator((e) => using(outPtr((s) => call(e, 5, "wp", "finding the device", id, s)), use));
const withVolume = <T>(id: string, use: (v: Ptr) => T): T => withDevice(id, (d) => using(activate(d, VOLUME, "opening its volume"), use));

function defaultId(e: Ptr, flow: Flow, role: number): string | null {
  const slot = Buffer.alloc(8);
  if (tryCall(e, 4, "uup", FLOWS.indexOf(flow), role, slot) < 0) return null; // there is none
  return using(slot.readBigUInt64LE(), idOf);
}

function read(device: Ptr, flow: Flow, defaults: { main: string | null; calls: string | null }, p: Ptr): SoundDevice {
  const id = idOf(device), store = outPtr((s) => call(device, 4, "up", "reading its properties", 0, s));
  const prop = (k: Buffer): Prop => readProp((s) => tryCall(store, 5, "pp", k, s));
  const text = (k: Buffer) => { const v = prop(k); return typeof v === "string" ? v.trim() : ""; };
  try {
    const box = prop(KEY.container), format = prop(KEY.format), form = prop(KEY.form);
    const off = readProp((s) => tryCall(p, 11, "wupp", id, 1, KEY.noEffects, s)); // the effects have a store of their own
    const v = using(activate(device, VOLUME, "opening its volume"), (vol) => {
      const range = [0, 1, 2].map(() => Buffer.alloc(4)); call(vol, 20, "ppp", "reading its range", ...range);
      const n = outU32((s) => call(vol, 5, "p", "counting its channels", s));
      return { volume: outF32((s) => call(vol, 9, "p", "reading its volume", s)), db: outF32((s) => call(vol, 8, "p", "reading its volume", s)), minDb: range[0].readFloatLE(), maxDb: range[1].readFloatLE(),
        muted: outU32((s) => call(vol, 15, "p", "reading whether it is muted", s)) !== 0, channels: Array.from({ length: Math.min(n, 8) }, (_, i) => outF32((s) => call(vol, 13, "up", "reading a channel", i, s))) };
    });
    return { id, flow, device: text(KEY.device), part: text(KEY.part), kind: KINDS[typeof form === "number" ? form : 0] ?? "other", container: Buffer.isBuffer(box) ? guidText(box) : null, usb: usbOf(text(KEY.path)), ...v,
      format: Buffer.isBuffer(format) ? readFormat(format) : null, isDefault: id === defaults.main, isDefaultForCalls: id === defaults.calls, enhancements: typeof off === "number" ? off === 0 : null };
  } finally { release(store); }
}

/** Every sound device that is plugged in and switched on. One that can't be read is left out, not the whole list. */
export function listSound(): SoundDevice[] {
  return policy((p) => enumerator((e) => FLOWS.flatMap((flow, f) => {
    const defaults = { main: defaultId(e, flow, 1), calls: defaultId(e, flow, 2) };
    return using(outPtr((s) => call(e, 3, "uup", "listing sound devices", f, ACTIVE, s)), (all) => {
      const out: SoundDevice[] = [];
      for (let i = 0, n = outU32((s) => call(all, 3, "p", "counting sound devices", s)); i < n; i++) {
        try { out.push(using(outPtr((s) => call(all, 4, "up", "opening a sound device", i, s)), (d) => read(d, flow, defaults, p))); } catch (err) { console.error("sound device:", (err as Error).message); }
      }
      return out;
    });
  })));
}

export type SoundChange = { volume: number } | { muted: boolean } | { channel: number; volume: number } | { format: SoundFormat } | { isDefault: true } | { isDefaultForCalls: true } | { enhancements: boolean };
const share = (v: number) => { if (!Number.isFinite(v)) throw new Error("That is not a volume."); return Math.min(1, Math.max(0, v)); };

export function changeSound(id: string, change: SoundChange): void {
  if ("channel" in change) return withVolume(id, (v) => call(v, 11, "ufp", "setting a channel", change.channel, share(change.volume), null));
  if ("volume" in change) return withVolume(id, (v) => call(v, 7, "fp", "setting the volume", share(change.volume), null));
  if ("muted" in change) return withVolume(id, (v) => call(v, 14, "up", "muting it", change.muted ? 1 : 0, null));
  if ("isDefault" in change) return policy((p) => { for (const role of [0, 1]) call(p, 13, "wu", "making it the default", id, role); });
  if ("isDefaultForCalls" in change) return policy((p) => call(p, 13, "wu", "making it the default for calls", id, 2));
  if ("enhancements" in change) return policy((p) => call(p, 12, "wupp", "changing Windows' sound effects", id, 1, KEY.noEffects, writtenProp(change.enhancements ? 0 : 1)));
  const { format } = change, box = boxFor(id, format);
  if (box === null) throw new Error("This device doesn't offer that quality.");
  policy((p) => call(p, 6, "wpp", "changing the quality", id, writeFormat(format, box), writeFormat({ ...format, bits: 32, float: true })));
}

const RATES = [44100, 48000, 88200, 96000, 176400, 192000], DEPTHS: [bits: number, box: number][] = [[16, 16], [24, 24], [24, 32], [32, 32]];
const asks = (client: Ptr, f: SoundFormat, box: number) => tryCall(client, 7, "upp", 1, writeFormat(f, box), null) === 0;
const boxFor = (id: string, f: SoundFormat): number | null => withDevice(id, (d) => using(activate(d, CLIENT, "asking what it can do"), (c) => DEPTHS.find(([bits, box]) => bits === f.bits && asks(c, f, box))?.[1] ?? null));
/** The qualities the device itself says it can do, as Windows' own list shows them. */
export function soundFormats(id: string, channels: number): SoundFormat[] {
  return withDevice(id, (d) => using(activate(d, CLIENT, "asking what it can do"), (c) => RATES.flatMap((rate) => [...new Set(DEPTHS.map(([bits]) => bits))]
    .map((bits) => ({ rate, bits, channels, float: false })).filter((f) => DEPTHS.some(([bits, box]) => bits === f.bits && asks(c, f, box))))));
}
/** What Windows runs a device at right now; used by the checks to see that a change arrived. */
export function runningFormat(id: string): SoundFormat | null {
  return withDevice(id, (d) => using(activate(d, CLIENT, "asking how it runs"), (c) => { const p = outPtr((s) => call(c, 8, "p", "asking how it runs", s)); try { return readFormat(bytesAt(p, 40)); } finally { free(p); } }));
}
