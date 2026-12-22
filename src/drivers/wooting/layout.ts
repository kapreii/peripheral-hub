import { wootingMatrixKeyId } from "@openmouse/keyboard-protocol/wooting";
import { WOOTING_KEYS } from "./keycodes.ts";

export interface KeyCap {
  /** OpenMouse / RGB-SDK key id. */
  id: string;
  label: string;
  /** Width in key units (1 = a letter key). */
  width: number;
  /** Firmware matrix index, `row << 5 | col`. */
  matrix: number;
  /** Wooting code the key sends out of the box (Wootility key table). */
  defaultCode: number;
}

const MATRIX: ReadonlyMap<string, number> = (() => {
  const m = new Map<string, number>();
  for (let row = 0; row < 8; row++) for (let col = 0; col < 32; col++) {
    const id = wootingMatrixKeyId(row, col);
    if (id) m.set(id, (row << 5) | col);
  }
  return m;
})();
const CODE = new Map(WOOTING_KEYS.map(([name, code]) => [name, code]));

function key(id: string, label: string, codeName: string, width = 1): KeyCap {
  const matrix = MATRIX.get(id);
  const defaultCode = CODE.get(codeName);
  if (matrix === undefined || defaultCode === undefined) throw new Error(`Layout key ${id} is unmapped.`);
  return { id, label, width, matrix, defaultCode };
}
const letters = (s: string) => [...s].map((c) => key(c, c.toUpperCase(), c.toUpperCase()));
const digits = [..."1234567890"].map((d) => key(d, d, d));

/** 60HE ANSI, as on the Wooting RGB SDK matrix diagram. */
export const WOOTING_60HE_LAYOUT: KeyCap[][] = [
  [key("esc", "Esc", "Escape"), ...digits, key("minus", "- _", "Underscore"), key("equal", "= +", "Plus"), key("backspace", "Backspace", "Backspace", 2)],
  [key("tab", "Tab", "Tab", 1.5), ...letters("qwertyuiop"), key("lbracket", "[ {", "OpenBracket"), key("rbracket", "] }", "CloseBracket"), key("backslash", "\\ |", "Backslash", 1.5)],
  [key("caps", "Caps", "CapsLock", 1.75), ...letters("asdfghjkl"), key("semicolon", "; :", "Colon"), key("quote", "' \"", "Quote"), key("enter", "Enter", "Enter", 2.25)],
  [key("lshift", "L-Shift", "Left Shift", 2.25), ...letters("zxcvbnm"), key("comma", ", <", "Comma"), key("period", ". >", "Dot"), key("slash", "/ ?", "Slash"), key("rshift", "R-Shift", "Right Shift", 2.75)],
  [key("lctrl", "L-Ctrl", "Left Ctrl", 1.25), key("lwin", "L-Win", "Left Windows", 1.25), key("lalt", "L-Alt", "Left Alt", 1.25),
    key("space", "Space", "Space", 6.25), key("ralt", "R-Alt", "Right Alt", 1.25), // OpenMouse's captured Toggle Key on Menu used matrix 0xab (5:11), which the SDK table names "rwin".
    key("rwin", "Menu", "Menu", 1.25),
    key("rctrl", "R-Ctrl", "Right Ctrl", 1.25), key("fn1", "Fn 1", "Fn 1", 1.25)],
];

const BY_MATRIX = new Map(WOOTING_60HE_LAYOUT.flat().map((k) => [k.matrix, k]));
export function keyByMatrix(matrix: number): KeyCap | undefined {
  return BY_MATRIX.get(matrix);
}
