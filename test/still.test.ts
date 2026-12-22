import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const css = readFileSync("src/styles.css", "utf8");
test("on the home screen nothing but a device you point at may move", () => {
  expect(css).toMatch(/\.screen\[data-view="home"\],\s*\.screen\[data-view="home"\] \*[^{]*\{[^}]*transition: none !important;[^}]*animation: none !important;/);
});
test("nothing asks for its own graphics layer all the time", () => {
  expect(css).not.toContain("will-change");
});
test("the lift under the pointer only uses what the graphics card can move without redrawing", () => {
  const rules = [...css.matchAll(/\.device[^{]*\{[^}]*?transition: ([^;]+) !important/g)].map((m) => m[1]).filter((r) => r !== "none"); // none: reduced motion
  expect(rules.length).toBeGreaterThan(0);
  for (const r of rules) for (const part of r.split(/,(?![^(]*\))/)) expect(part.trim()).toMatch(/^(transform|opacity) /);
  expect(css).not.toMatch(/\.device[^{]*\{[^}]*animation: (?!none)/); // nothing runs by itself
});
