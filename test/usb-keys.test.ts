import { expect, test } from "vitest";
import { shortcutFromEvent, shortcutLabel, USB_KEYS } from "../src/core/usb-keys.ts";
const ev = (code: string, m = {}) => ({ code, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...m });
test("a pressed combination becomes the mouse's shortcut format", () => {
  expect(shortcutFromEvent(ev("KeyC", { ctrlKey: true }))).toBe("key:1:6");
  expect(shortcutFromEvent(ev("F13"))).toBe("key:0:104");
  expect(shortcutFromEvent(ev("KeyS", { metaKey: true, shiftKey: true }))).toBe("key:10:22");
});
test("a modifier alone waits for the rest; unknown keys are ignored", () => {
  expect(shortcutFromEvent(ev("ControlLeft", { ctrlKey: true }))).toBeNull();
  expect(shortcutFromEvent(ev("LaunchApp1"))).toBeNull();
});
test("reads back as words", () => {
  expect(shortcutLabel(1, 6)).toBe("Ctrl + C");
  expect(shortcutLabel(15, 0)).toBe("Ctrl + Shift + Alt + Win");
  expect(shortcutLabel(0, 200)).toBe("Key 200");
});
test("no code or usage appears twice", () => {
  expect(new Set(USB_KEYS.map((k) => k[0])).size).toBe(USB_KEYS.length);
  expect(new Set(USB_KEYS.map((k) => k[1])).size).toBe(USB_KEYS.length);
});
