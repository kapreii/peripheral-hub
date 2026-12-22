import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

// The hub must be easy to read: text must reach 4.5:1 (WCAG AA) and control outlines 3:1, measured from the real CSS.
// These are the colors every theme shares, on the colors the page starts with. test/themes.test.ts checks each theme.
const css = readFileSync("src/styles.css", "utf8");
const v = (name: string) => new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`).exec(css)?.[1] ?? "#000000";
const lum = (h: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test("switches, boxes and slider tracks stand out from the panels", () => {
  for (const panel of ["panel", "panel-hi"]) expect(ratio(v("edge"), v(panel))).toBeGreaterThanOrEqual(3);
});
test("body and secondary text", () => {
  for (const panel of ["bg-top", "panel", "panel-hi"]) for (const text of ["text", "muted", "accent-soft"]) expect(ratio(v(text), v(panel))).toBeGreaterThanOrEqual(4.5);
});
test("the filled part of a slider stands out from the rest of its track", () => {
  const [, fill, rest] = /slider-runnable-track \{[^}]*?linear-gradient\(90deg, var\(--([\w-]+)\) var\(--pct, 0%\), var\(--([\w-]+)\)/s.exec(css)!;
  expect(fill).toBe("hue"); // each section sets it to one of these
  for (const hue of ["teal", "amber", "rose", "sky", "mint"]) expect(ratio(v(hue), v(rest)), hue).toBeGreaterThanOrEqual(3);
});

test("labels stay readable on a key while it is pressed and once it has actuated", () => {
  for (const fill of ["travel-fill", "actuated-fill"]) expect(ratio("#ffffff", v(fill)), fill).toBeGreaterThanOrEqual(4.5);
});
test("every section color works for headings on every panel, and dark text works on it", () => {
  for (const hue of ["teal", "amber", "rose", "sky", "mint"]) {
    for (const panel of ["bg-top", "panel", "panel-hi"]) expect(ratio(v(hue), v(panel)), `${hue} on ${panel}`).toBeGreaterThanOrEqual(4.5);
    expect(ratio(v("on-accent"), v(hue)), hue).toBeGreaterThanOrEqual(4.5);
  }
});

test("keycaps: legend and value over the whole cap", () => {
  const [, a, b] = /\n\.key \{[^}]*?background: linear-gradient\(180deg, (#\w{6}), (#\w{6})\)/.exec(css)!;
  for (const cap of [a, b]) expect(ratio(v("key-text"), cap)).toBeGreaterThanOrEqual(7);
});
