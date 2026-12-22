import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const css = readFileSync("src/styles.css", "utf8");
test("transitions and animations are switched off for the whole home screen", () => {
  expect(css).toMatch(/\.screen\[data-view="home"\],\s*\.screen\[data-view="home"\] \*[^{]*\{[^}]*transition: none !important;[^}]*animation: none !important;/);
});
test("nothing asks for its own graphics layer all the time", () => {
  expect(css).not.toContain("will-change");
});
