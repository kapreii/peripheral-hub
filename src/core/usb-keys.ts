// The keys of a full-size keyboard: KeyboardEvent.code, USB HID keyboard usage, label.
export const USB_KEYS: readonly [code: string, usage: number, label: string][] = [
  ...[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((c, i): [string, number, string] => [`Key${c}`, 4 + i, c]),
  ...[..."1234567890"].map((c, i): [string, number, string] => [`Digit${c}`, 30 + i, c]),
  ["Enter", 40, "Enter"], ["Escape", 41, "Esc"], ["Backspace", 42, "Backspace"], ["Tab", 43, "Tab"], ["Space", 44, "Space"],
  ["Minus", 45, "-"], ["Equal", 46, "="], ["BracketLeft", 47, "["], ["BracketRight", 48, "]"], ["Backslash", 49, "\\"],
  ["Semicolon", 51, ";"], ["Quote", 52, "'"], ["Backquote", 53, "`"], ["Comma", 54, ","], ["Period", 55, "."], ["Slash", 56, "/"], ["CapsLock", 57, "Caps"],
  ...Array.from({ length: 12 }, (_, i): [string, number, string] => [`F${i + 1}`, 58 + i, `F${i + 1}`]),
  ["PrintScreen", 70, "PrtSc"], ["ScrollLock", 71, "ScrLk"], ["Pause", 72, "Pause"], ["Insert", 73, "Ins"], ["Home", 74, "Home"], ["PageUp", 75, "PgUp"],
  ["Delete", 76, "Del"], ["End", 77, "End"], ["PageDown", 78, "PgDn"], ["ArrowRight", 79, "→"], ["ArrowLeft", 80, "←"], ["ArrowDown", 81, "↓"], ["ArrowUp", 82, "↑"],
  ["NumLock", 83, "NumLk"], ["NumpadDivide", 84, "Num /"], ["NumpadMultiply", 85, "Num *"], ["NumpadSubtract", 86, "Num −"], ["NumpadAdd", 87, "Num +"], ["NumpadEnter", 88, "Num ⏎"],
  ...[..."1234567890"].map((c, i): [string, number, string] => [`Numpad${c}`, 89 + i, `Num ${c}`]), ["NumpadDecimal", 99, "Num ."],
  ["ContextMenu", 101, "Menu"], ...Array.from({ length: 12 }, (_, i): [string, number, string] => [`F${i + 13}`, 104 + i, `F${i + 13}`]),
];
const BY_CODE = new Map(USB_KEYS.map(([code, usage]) => [code, usage]));
const LABEL = new Map(USB_KEYS.map(([, usage, label]) => [usage, label]));
const MODIFIERS = [[1, "Ctrl"], [2, "Shift"], [4, "Alt"], [8, "Win"]] as const;

type KeyPress = Pick<KeyboardEvent, "code" | "ctrlKey" | "shiftKey" | "altKey" | "metaKey">;
/** The mouse action for a pressed combination, or null while only modifiers are down. */
export function shortcutFromEvent(e: KeyPress): `key:${number}:${number}` | null {
  const usage = BY_CODE.get(e.code);
  if (usage === undefined) return null;
  return `key:${(e.ctrlKey ? 1 : 0) | (e.shiftKey ? 2 : 0) | (e.altKey ? 4 : 0) | (e.metaKey ? 8 : 0)}:${usage}`;
}
export function shortcutLabel(modifiers: number, usage: number): string {
  const parts: string[] = MODIFIERS.filter(([bit]) => modifiers & bit).map(([, name]) => name);
  if (usage) parts.push(LABEL.get(usage) ?? `Key ${usage}`);
  return parts.join(" + ");
}
