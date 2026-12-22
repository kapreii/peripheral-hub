import { WOOTING_60HE_LAYOUT } from "../drivers/wooting/layout.ts";
import { wootingDksPayload, type WootingAkcPayloadWrite, type WootingRapidTriggerTarget } from "@openmouse/keyboard-protocol/wooting";
import { depthRaw } from "../drivers/wooting/ops.ts";
import { WOOTING_NO_KEY } from "../drivers/wooting/keycodes.ts";
import type { AkcKind } from "./keyboard-view.ts";

export function toggleSelection(selection: readonly number[], matrix: number): number[] {
  return selection.includes(matrix) ? selection.filter((m) => m !== matrix) : [...selection, matrix];
}

type Fields = Record<string, string | boolean | undefined>;
type Result = { ok: true; keyIndex: number; payload: WootingAkcPayloadWrite } | { ok: false; error: string };
const num = (f: Fields, k: string) => Number(f[k] ?? 0);

/** Builds the driver payload for one advanced key from the form and the selected keys. */
export function akcRequest(kind: AkcKind, fields: Fields, selection: readonly number[]): Result {
  const two = kind === "rappySnappy" || kind === "socd";
  if (two && selection.length !== 2) return { ok: false, error: "Select exactly 2 keys." };
  if (!two && selection.length !== 1) return { ok: false, error: "Select exactly 1 key." };
  const [keyIndex, secondaryKey] = selection;
  switch (kind) {
    case "rappySnappy":
      return { ok: true, keyIndex, payload: { kind, secondaryKey, socdMode: num(fields, "socdMode") } };
    case "socd":
      return { ok: true, keyIndex, payload: { kind, secondaryKey, socdMode: num(fields, "socdMode"), inputBothOnBottomOut: fields.inputBoth === true } };
    case "modTap":
    {
      const holdMs = fields.holdMs === undefined ? null : num(fields, "holdMs");
      if (holdMs !== null && !(holdMs >= 10 && holdMs <= 1000)) return { ok: false, error: "Hold time must be 10 to 1000 ms." };
      // Wootility stores the hold time in 10 ms steps.
      return { ok: true, keyIndex, payload: { kind, tapKey: num(fields, "tapKey"), holdKey: num(fields, "holdKey"), jitActivation: num(fields, "jit"), ...(holdMs === null ? {} : { holdDurationRaw: Math.round(holdMs / 10) }) } };
    }
    case "toggleKey":
      return { ok: true, keyIndex, payload: { kind, keybind: num(fields, "keybind") } };
    case "dks": {
      const actions = [0, 1, 2, 3].map((b) => {
        const code = num(fields, `dksKey${b}`);
        return {
          keybind: code === WOOTING_NO_KEY ? null : code,
          transitions: [0, 1, 2, 3].map((p) => num(fields, `dksPoint${b}_${p}`)) as [0 | 1 | 2 | 3, 0 | 1 | 2 | 3, 0 | 1 | 2 | 3, 0 | 1 | 2 | 3],
        };
      });
      if (actions.every((a) => a.keybind === null)) return { ok: false, error: "Choose at least one DKS binding." };
      // "Hold" keeps whatever state the binding is in, and it starts released: four Holds never press anything.
      const idle = actions.findIndex((a) => a.keybind !== null && a.transitions.every((t) => t === 0));
      if (idle >= 0) return { ok: false, error: `Binding ${idle + 1} has a key but no action at any point of the press.` };
      const depth = fields.dksDepth === undefined ? null : num(fields, "dksDepth");
      if (depth !== null && !(depth >= 0.1 && depth <= 4)) return { ok: false, error: "The bottom-out point must be 0.1 to 4.0 mm." };
      return { ok: true, keyIndex, payload: wootingDksPayload(actions as never, depth === null ? undefined : depthRaw(depth)) };
    }
  }
}

/** "#rrggbb" to RGB565, the colour format of Wooting's colour pages. */
export function hexToRgb565(hex: string): number {
  const v = parseInt(hex.replace("#", ""), 16);
  const r = (v >> 16) & 0xff, g = (v >> 8) & 0xff, b = v & 0xff;
  return ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3);
}

/** RGB565 back to "#rrggbb", to show the keyboard's own colour in the colour box. */
export function rgb565ToHex(v: number): string {
  const wide = (x: number, bits: number) => Math.round((x / (2 ** bits - 1)) * 255).toString(16).padStart(2, "0");
  return `#${wide((v >> 11) & 31, 5)}${wide((v >> 5) & 63, 6)}${wide(v & 31, 5)}`;
}

export interface RapidForm { on: boolean; mm: number; continuous: boolean; /** Letting go has its own sensitivity. */ split?: boolean; releaseMm?: number }
export type RapidField = "keyRtEnabled" | "keyRtSensitivity" | "keyRtContinuous" | "keyRtSplit" | "keyRtRelease";
/**
 * What to write after one Rapid Trigger control changed. Moving the sensitivity, or turning continuous mode
 * on, also turns Rapid Trigger on: with it off the board stores no sensitivity and the slider would snap back.
 */
export function rapidEdit(changed: RapidField, f: RapidForm): WootingRapidTriggerTarget {
  const on = f.on || changed === "keyRtSensitivity" || changed === "keyRtRelease" || (changed === "keyRtContinuous" && f.continuous) || (changed === "keyRtSplit" && !!f.split);
  if (!on) return { enabled: false };
  // Wootility: the first sensitivity is for pressing, the second for releasing.
  return { sensitivityMm: f.mm, continuous: f.continuous, ...(f.split ? { secondarySensitivityMm: f.releaseMm ?? f.mm } : {}) };
}

export type Point = [x: number, y: number];
/** Points along a pointer move, no further apart than `step`, so a fast drag cannot jump over a key. */
export function pointsBetween(from: Point, to: Point, step: number): Point[] {
  const n = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / step));
  return Array.from({ length: n }, (_, i) => [from[0] + ((to[0] - from[0]) * (i + 1)) / n, from[1] + ((to[1] - from[1]) * (i + 1)) / n]);
}

/** The code a right-click in Remap puts back: the factory key on the main layer, "no key" on Fn layers. */
export function restoreCode(layer: number, matrix: number): number | null {
  const key = WOOTING_60HE_LAYOUT.flat().find((k) => k.matrix === matrix);
  if (!key) return null;
  return layer === 0 ? key.defaultCode : WOOTING_NO_KEY;
}

/** Selection after sweeping the pointer over keys: adds them, or removes them when the sweep started on a selected key. */
export function dragSelection(selection: readonly number[], anchor: number, swept: readonly number[]): number[] {
  const removing = selection.includes(anchor);
  const set = new Set(swept);
  if (removing) return selection.filter((k) => !set.has(k));
  const out = [...selection];
  for (const k of swept) if (!out.includes(k)) out.push(k);
  return out;
}

const keysOf = (pick: (id: string) => boolean) => WOOTING_60HE_LAYOUT.flat().filter((k) => pick(k.id)).map((k) => k.matrix);
/** One-click selections. */
export const QUICK_SELECTIONS: readonly { id: string; label: string; keys: number[] }[] = [
  { id: "wasd", label: "WASD", keys: keysOf((id) => /^[wasd]$/.test(id)) },
  { id: "letters", label: "Letters", keys: keysOf((id) => /^[a-z]$/.test(id)) },
  { id: "numbers", label: "Numbers", keys: keysOf((id) => /^\d$/.test(id)) },
  { id: "modifiers", label: "Modifiers", keys: keysOf((id) => /^([lr](shift|ctrl|win|alt)|caps|tab|fn1)$/.test(id)) },
];
