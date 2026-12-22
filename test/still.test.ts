import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const css = readFileSync("src/styles.css", "utf8");
test("on the home screen nothing but the card you point at may move", () => {
  expect(css).toMatch(/\.screen\[data-view="home"\],\s*\.screen\[data-view="home"\] \*[^{]*\{[^}]*transition: none !important;[^}]*animation: none !important;/);
});
test("nothing asks for its own graphics layer all the time", () => {
  expect(css).not.toContain("will-change");
});
test("the lift under the pointer only uses what the graphics card can move without redrawing", () => {
  const rules = [...css.matchAll(/:is\(\.tile, \.other\)[^{]*\{[^}]*?transition: ([^;]+) !important/g)].map((m) => m[1]).filter((r) => r !== "none"); // none: reduced motion
  expect(rules.length).toBeGreaterThan(0);
  for (const r of rules) for (const part of r.split(/,(?![^(]*\))/)) expect(part.trim()).toMatch(/^(transform|opacity) /);
  expect(css).not.toMatch(/\.(device|tile|other)\b[^{]*\{[^}]*animation: (?!none)/); // nothing runs by itself
  expect(css).not.toMatch(/\.device\b[^{]*:(hover|focus-visible|active)/); // the picture itself stays where it is
});
// On a real PC with Windows' animation effects off, every movement in the hub was gone. Its own switch decides, not Windows.
test("Windows' own animation setting doesn't switch the hub's movement off; the hub's switch does", () => {
  expect(css).not.toContain("prefers-reduced-motion");
  expect(readFileSync("src/main.ts", "utf8")).not.toMatch(/still = \(\) => .*prefers-reduced-motion/);
  expect(css).toMatch(/\[data-calm\] \*[^{]*\{ animation: none !important; transition: none !important; \}/);
});
