// Key presses for a deck's keys, through Windows' SendInput. Programs see them like a real keyboard's.
import { createRequire } from "node:module";
import type { MediaKey } from "../../src/gear/deck.ts";

export type KeyEvent = { vk: number; up: boolean } | { char: number; up: boolean };
const MEDIA: Record<MediaKey, number> = { play: 0xb3, next: 0xb0, previous: 0xb1, stop: 0xb2, louder: 0xaf, quieter: 0xae, mute: 0xad };
const tap = (vk: number): KeyEvent[] => [{ vk, up: false }, { vk, up: true }];
export const hotkeyEvents = (codes: readonly number[]): KeyEvent[] => [...codes.map((vk) => ({ vk, up: false })), ...[...codes].reverse().map((vk) => ({ vk, up: true }))];
export const mediaEvents = (key: MediaKey): KeyEvent[] => tap(MEDIA[key]);
/** By character, so it doesn't matter which keyboard language is set. */
export const textEvents = (text: string): KeyEvent[] => [...text.replace(/\r\n?/g, "\n").split("")].flatMap((c) => (c === "\n" ? tap(0x0d) : c === "\t" ? tap(0x09) : [{ char: c.charCodeAt(0), up: false }, { char: c.charCodeAt(0), up: true }]));

/** Keys that sit apart from the number pad, which would otherwise answer for them. */
const EXTENDED = new Set([0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x2c, 0x2d, 0x2e, 0x5b, 0x5c, 0xa3, 0xa5, 0xad, 0xae, 0xaf, 0xb0, 0xb1, 0xb2, 0xb3]);
export const INPUT_SIZE = 40;
/** Windows' INPUT records for a 64-bit program. */
export function packInputs(events: readonly KeyEvent[], scanOf: (vk: number) => number): Buffer {
  const b = Buffer.alloc(events.length * INPUT_SIZE);
  events.forEach((e, i) => {
    const at = i * INPUT_SIZE; b.writeUInt32LE(1, at); const up = e.up ? 2 : 0;
    if ("char" in e) { b.writeUInt16LE(e.char, at + 10); b.writeUInt32LE(4 | up, at + 12); }
    else { b.writeUInt16LE(e.vk, at + 8); b.writeUInt16LE(scanOf(e.vk) & 0xffff, at + 10); b.writeUInt32LE((EXTENDED.has(e.vk) ? 1 : 0) | up, at + 12); }
  });
  return b;
}

let windows: ((e: readonly KeyEvent[]) => boolean) | null = null;
/** true when Windows took them all. It refuses when the program in front runs as administrator and the hub doesn't. */
export function sendKeys(events: readonly KeyEvent[]): boolean {
  if (!windows) {
    const lib = (createRequire(import.meta.url)("koffi") as typeof import("koffi")).load("user32.dll");
    const send = lib.func("SendInput", "uint", ["uint", "void *", "int"]), scan = lib.func("MapVirtualKeyW", "uint", ["uint", "uint"]);
    windows = (e) => (send(e.length, packInputs(e, (vk) => scan(vk, 0) as number), INPUT_SIZE) as number) === e.length;
  }
  return windows(events);
}
