// The live key stream of Wooting boards, decoded as Wooting's own open-source analog SDK does
// (github.com/WootingKb/wooting-analog-sdk, device.rs). Reading it changes nothing on the keyboard.
import { WOOTING_60HE_LAYOUT } from "../drivers/wooting/layout.ts";

export interface KeyDepth { matrix: number; mm: number; /** The board's own verdict; null when the protocol doesn't say. */ actuated: boolean | null }

export const TRAVEL_MM = 4;
const PAGE_V1 = 0xff54, PAGE_V2 = 0xff53;

// USB keyboard usage and KeyboardEvent.code for every key on the picture, by layout id.
const punctuation: Record<string, [number, string]> = {
  esc: [0x29, "Escape"], minus: [0x2d, "Minus"], equal: [0x2e, "Equal"], backspace: [0x2a, "Backspace"], tab: [0x2b, "Tab"],
  lbracket: [0x2f, "BracketLeft"], rbracket: [0x30, "BracketRight"], backslash: [0x31, "Backslash"], caps: [0x39, "CapsLock"],
  semicolon: [0x33, "Semicolon"], quote: [0x34, "Quote"], enter: [0x28, "Enter"], lshift: [0xe1, "ShiftLeft"], comma: [0x36, "Comma"],
  period: [0x37, "Period"], slash: [0x38, "Slash"], rshift: [0xe5, "ShiftRight"], lctrl: [0xe0, "ControlLeft"], lwin: [0xe3, "MetaLeft"],
  lalt: [0xe2, "AltLeft"], space: [0x2c, "Space"], ralt: [0xe6, "AltRight"], rwin: [0x65, "ContextMenu"], rctrl: [0xe4, "ControlRight"],
};
function hid(id: string): [number, string] | null {
  if (/^[a-z]$/.test(id)) return [0x04 + id.charCodeAt(0) - 97, `Key${id.toUpperCase()}`];
  if (/^\d$/.test(id)) return [id === "0" ? 0x27 : 0x1d + Number(id), `Digit${id}`];
  return punctuation[id] ?? null; // the Fn key sends nothing over USB
}
const BY_USAGE = new Map<number, number>(), BY_CODE = new Map<string, number>();
for (const k of WOOTING_60HE_LAYOUT.flat()) {
  const h = hid(k.id);
  if (h) { BY_USAGE.set(h[0], k.matrix); BY_CODE.set(h[1], k.matrix); }
}
export const matrixForUsage = (usage: number): number | null => BY_USAGE.get(usage) ?? null;
export const matrixForCode = (code: string): number | null => BY_CODE.get(code) ?? null;

/** Protocol 2: 4-byte entries [position, key, actuated bit | key namespace | low 2 depth bits, high 8 depth bits]. */
export function decodeAnalogV2(data: Uint8Array): KeyDepth[] {
  const out: KeyDepth[] = [];
  for (let i = 0; i + 3 < data.length; i += 4) {
    const value = (data[i + 3] << 2) | (data[i + 2] >> 6);
    if (value) out.push({ matrix: data[i], mm: (value / 1023) * TRAVEL_MM, actuated: (data[i + 2] & 1) === 1 });
  }
  return out;
}

/** Protocol 1: 3-byte entries [key code u16, depth 0-255]. Keys are named by what they type, not where they are. */
export function decodeAnalogV1(data: Uint8Array): KeyDepth[] {
  const out: KeyDepth[] = [];
  for (let i = 0; i + 2 < data.length; i += 3) {
    const matrix = data[i] === 0 ? matrixForUsage(data[i + 1]) : null;
    if (data[i + 2] && matrix !== null) out.push({ matrix, mm: (data[i + 2] / 255) * TRAVEL_MM, actuated: null });
  }
  return out;
}

/** The streaming interface that belongs to the same board as the settings interface `config`. */
export function analogSource(devices: readonly HIDDevice[], config: HIDDevice): { device: HIDDevice; version: 1 | 2 } | null {
  const find = (page: number) => devices.find((d) => d.vendorId === config.vendorId && d.productId === config.productId && d.collections.some((c) => c.usagePage === page));
  const v2 = find(PAGE_V2);
  if (v2) return { device: v2, version: 2 };
  const v1 = find(PAGE_V1);
  return v1 ? { device: v1, version: 1 } : null;
}

/** Opens the stream; the returned function stops it. */
export async function openAnalog(source: { device: HIDDevice; version: 1 | 2 }, onFrame: (keys: KeyDepth[]) => void): Promise<() => void> {
  const { device, version } = source, decode = version === 2 ? decodeAnalogV2 : decodeAnalogV1;
  if (!device.opened) await device.open();
  const listener = (e: HIDInputReportEvent) => onFrame(decode(new Uint8Array(e.data.buffer, e.data.byteOffset, e.data.byteLength)));
  device.addEventListener("inputreport", listener);
  return () => device.removeEventListener("inputreport", listener);
}
