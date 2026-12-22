import { expect, test } from "vitest";
import { slider } from "../src/ui/parts.ts";
// The keyboard stores 0.2 mm as 51 / 256: a real 60HE made the box show "0.19921875".
test("a slider shows what was set, not how the device stores it", () => {
  const html = slider("actuation", "Default actuation", { min: 0.1, max: 4, step: 0.1, value: 51 / 256, unit: "mm" });
  expect([...html.matchAll(/ value="([^"]*)"/g)].map((m) => m[1])).toEqual(["0.2", "0.2"]);
  expect(slider("x", "x", { min: 0, max: 4, step: 0.05, value: 0.15234375 }).match(/type="number".* value="([^"]*)"/)![1]).toBe("0.15");
  expect(slider("dpi", "DPI", { min: 1, max: 40000, step: 1, value: 1337, dpiScale: true })).toContain('value="1337"');
});
