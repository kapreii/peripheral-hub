import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { deskVars, hexOf, isDesk, isTheme, lookVars, quietTone, THEMES, themeVars } from "../src/ui/themes.ts";

// The hub must be easy to read: text must reach 4.5:1 (WCAG AA) and control outlines 3:1, in every theme.
const css = readFileSync("src/styles.css", "utf8");
const fixed = (name: string) => new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`).exec(css)![1];
const lum = (h: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const HUES = ["teal", "amber", "rose", "sky", "mint"];

test("there is a bunch of them, and the four from before are still there under the same names", () => {
  expect(THEMES.length).toBeGreaterThanOrEqual(14);
  expect(new Set(THEMES.map((t) => t.id)).size).toBe(THEMES.length);
  expect(new Set(THEMES.map((t) => t.name)).size).toBe(THEMES.length);
  expect(THEMES.slice(0, 4).map((t) => t.id)).toEqual(["dusk", "tide", "ember", "midnight"]);
});
test("a saved theme that no longer exists is recognised as such", () => {
  expect(isTheme("dusk")).toBe(true);
  for (const bad of ["nope", "", null, undefined, 3, "constructor"]) expect(isTheme(bad)).toBe(false);
});
test("every theme sets the same things, so nothing of the last one stays behind", () => {
  const names = Object.keys(themeVars("dusk")).sort();
  expect(names.length).toBeGreaterThan(20);
  for (const t of THEMES) expect(Object.keys(themeVars(t.id)).sort(), t.id).toEqual(names);
});
test("no two themes look the same", () => {
  expect(new Set(THEMES.map((t) => JSON.stringify(themeVars(t.id)))).size).toBe(THEMES.length);
});
test("the color maths agree with known colors", () => {
  expect(hexOf(1, 0, 0)).toBe("#ffffff"); expect(hexOf(0, 0, 0)).toBe("#000000");
  expect(hexOf(0.628, 0.2577, 29.23)).toBe("#ff0000");
});

describe("the desk has its own color, apart from the theme", () => {
  const sheets = ["--s1", "--s2", "--s3", "--s4", "--s5", "--s6"];
  test("left alone it follows the theme", () => {
    for (const t of THEMES) expect(lookVars(t.id, null)).toEqual(themeVars(t.id));
  });
  test("any desk goes with any theme: only the mat changes, never the text or the controls", () => {
    for (const t of THEMES) for (const d of THEMES) {
      const v = lookVars(t.id, d.id);
      for (const [k, x] of Object.entries(v)) expect(x, `${t.id} + ${d.id} ${k}`).toBe((sheets.includes(k) ? themeVars(d.id) : themeVars(t.id))[k]);
    }
  });
  test("your own color becomes six sheets from dark to light, and stays that color", () => {
    const s = deskVars("#2f6fd0");
    expect(Object.keys(s)).toEqual(sheets);
    const l = sheets.map((k) => lum(s[k])); expect([...l].sort((a, b) => a - b)).toEqual(l); expect(new Set(l).size).toBe(6);
    for (const k of sheets) { const [r, g, b] = [1, 3, 5].map((i) => parseInt(s[k].slice(i, i + 2), 16)); expect(b, k).toBeGreaterThan(Math.max(r, g)); }
  });
  test("even black or white leaves the dark devices visible", () => {
    for (const c of ["#000000", "#ffffff", "#ff0000", "#0000ff", "#101010", "#ffff00"]) for (const k of ["--s3", "--s4"]) expect(ratio(deskVars(c)[k], "#141414"), `${c} ${k}`).toBeGreaterThanOrEqual(1.5);
  });
  test("only real choices are taken from what was saved", () => {
    for (const ok of [null, "infected", "#a1b2c3"]) expect(isDesk(ok)).toBe(true);
    for (const bad of ["nope", "#abc", "red", "#12345g", undefined, 4, "url(x)"]) expect(isDesk(bad)).toBe(false);
  });
});

describe.each(THEMES.map((t) => t.id))("%s is readable", (id) => {
  const v = themeVars(id), at = (n: string) => v[`--${n}`] ?? fixed(n);
  const grounds = ["bg-top", "bg-bottom", "panel", "panel-hi"];
  test("text", () => {
    for (const g of grounds) for (const t of ["text", "muted", "accent-soft"]) expect(ratio(at(t), at(g)), `${t} on ${g}`).toBeGreaterThanOrEqual(4.5);
    expect(ratio(at("text"), at("field")), "text in boxes").toBeGreaterThanOrEqual(7);
    for (const b of ["btn-a", "btn-b", "btn-c", "btn-d"]) expect(ratio(at("text"), at(b)), b).toBeGreaterThanOrEqual(4.5);
  });
  test("headings and section colors", () => {
    for (const h of [...HUES, "accent"]) {
      for (const g of ["bg-top", "panel", "panel-hi"]) expect(ratio(at(h), at(g)), `${h} on ${g}`).toBeGreaterThanOrEqual(4.5);
      expect(ratio(at("on-accent"), at(h)), `dark text on ${h}`).toBeGreaterThanOrEqual(4.5);
      expect(ratio(at(h), at("line")), `${h} slider`).toBeGreaterThanOrEqual(3);
    }
  });
  test("a selected key", () => {
    for (const k of ["key-on-a", "key-on-b"]) expect(ratio("#ffffff", at(k)), k).toBeGreaterThanOrEqual(4.5);
  });
  test("outlines", () => {
    for (const g of ["panel", "panel-hi"]) expect(ratio(at("edge"), at(g)), g).toBeGreaterThanOrEqual(3);
  });
  test("a dark keyboard can be told apart from the mat it lies on", () => {
    // The 60HE's case is about #141414. It lies on the middle sheets.
    for (const s of ["s3", "s4"]) expect(ratio(at(s), "#141414"), s).toBeGreaterThanOrEqual(1.5);
  });
});

describe("the small link in the corner", () => {
  const lum = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  test("is a few tones lighter than a dark theme and a few tones deeper than a bright one", () => {
    for (const { id } of THEMES) { const v = themeVars(id), t = quietTone(v["--bg-top"], v["--accent"]); expect(lum(t), id).toBeGreaterThan(lum(v["--bg-top"])); }
    for (const ground of ["#ffffff", "#f4e9d8", "#cfe3ff"]) expect(lum(quietTone(ground, "#3366cc")), ground).toBeLessThan(lum(ground));
  });
  test("stays quieter than the text, and still easy to read", () => {
    for (const { id } of THEMES) { const v = themeVars(id), t = quietTone(v["--bg-top"], v["--accent"]), c = contrast(t, v["--bg-top"]); expect(c, id).toBeGreaterThanOrEqual(4.5); expect(c, id).toBeLessThan(contrast(v["--muted"], v["--bg-top"])); }
    for (const ground of ["#ffffff", "#f4e9d8", "#cfe3ff"]) expect(contrast(quietTone(ground, "#ffee88"), ground), ground).toBeGreaterThanOrEqual(4.5);
  });
});
