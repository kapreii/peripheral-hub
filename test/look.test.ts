import { describe, expect, test } from "vitest";
import { DEFAULT_LOOK, lookFrom, TEXT_MAX, TEXT_MIN } from "../src/ui/look.ts";
import { customVars, glowOf, isTheme, lookVars, themeVars } from "../src/ui/themes.ts";

const lum = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

describe("what is remembered about the look", () => {
  test("a first start is Graphite at normal size", () => {
    expect(lookFrom(null)).toEqual(DEFAULT_LOOK);
    expect(DEFAULT_LOOK).toMatchObject({ mat: "graphite", desk: null, glow: null, textSize: 100, photos: true });
  });
  test("everything chosen comes back", () => {
    const mine = { mat: "custom", custom: { ground: "#20304a", accent: "#ff9900" }, desk: "#112233", glow: "off", photos: false, textSize: 140, bold: true, calm: true, rail: false, tab: "rgb", colors: { a: "Black" } };
    expect(lookFrom(JSON.parse(JSON.stringify(mine)))).toEqual(mine);
  });
  test("choices from before 0.11 are taken over", () => {
    expect(lookFrom({ v: 2, mat: "dusk", desk: "tide", photos: false, colors: { x: "White" } })).toMatchObject({ mat: "dusk", desk: "tide", photos: false, colors: { x: "White" }, textSize: 100 });
  });
  test("one bad value falls back on its own, the rest stays", () => {
    const l = lookFrom({ mat: "nope", desk: "url(x)", glow: "red", textSize: 9999, custom: { ground: "blue", accent: "#ff9900" }, bold: "yes", tab: 3, colors: [1], photos: false });
    expect(l).toEqual({ ...DEFAULT_LOOK, photos: false, textSize: TEXT_MAX, custom: { ...DEFAULT_LOOK.custom, accent: "#ff9900" } });
    expect(lookFrom({ textSize: 3 }).textSize).toBe(TEXT_MIN);
    for (const junk of [3, "x", [], undefined]) expect(lookFrom(junk)).toEqual(DEFAULT_LOOK);
  });
});

describe("a theme of your own", () => {
  const picks = ["#000000", "#ffffff", "#ff0000", "#00ff00", "#0000ff", "#ffff00", "#00ffff", "#ff00ff", "#808080", "#123456", "#8a2be2", "#d2691e"];
  test("counts as a theme and sets exactly what every other one sets", () => {
    expect(isTheme("custom")).toBe(true);
    expect(Object.keys(customVars({ ground: "#204060", accent: "#ffaa00" })).sort()).toEqual(Object.keys(themeVars("graphite")).sort());
  });
  test("stays readable whatever two colors are picked", () => {
    for (const ground of picks) for (const accent of picks) {
      const v = customVars({ ground, accent }), why = `${ground} + ${accent}`;
      for (const g of ["bg-top", "bg-bottom", "panel", "panel-hi", "field"]) for (const t of ["text", "muted", "accent"]) expect(ratio(v[`--${t}`], v[`--${g}`]), `${t} on ${g}, ${why}`).toBeGreaterThanOrEqual(4.5);
      for (const b of ["btn-a", "btn-b", "btn-c", "btn-d"]) expect(ratio(v["--text"], v[`--${b}`]), `${b}, ${why}`).toBeGreaterThanOrEqual(4.5);
      expect(ratio(v["--on-accent"], v["--accent"]), why).toBeGreaterThanOrEqual(4.5);
      expect(ratio(v["--edge"], v["--panel"]), `edge, ${why}`).toBeGreaterThanOrEqual(3);
    }
  });
  test("follows the picks: another background and another highlight look different", () => {
    const a = customVars({ ground: "#204060", accent: "#ffaa00" }), b = customVars({ ground: "#602020", accent: "#ffaa00" }), c = customVars({ ground: "#204060", accent: "#33ddaa" });
    expect(a["--panel"]).not.toBe(b["--panel"]); expect(a["--accent"]).toBe(b["--accent"]); expect(a["--accent"]).not.toBe(c["--accent"]); expect(a["--panel"]).toBe(c["--panel"]);
    expect(lum(customVars({ ground: "#000000", accent: "#ffffff" })["--bg-top"])).toBeLessThan(0.004); // black is black
  });
  test("its desk follows it, until the desk gets a color of its own", () => {
    const custom = { ground: "#204060", accent: "#ffaa00" };
    expect(lookVars("custom", null, custom)["--s3"]).toBe(customVars(custom)["--s3"]);
    expect(lookVars("custom", "ember", custom)["--s3"]).toBe(themeVars("ember")["--s3"]);
  });
});

describe("the glow under the devices", () => {
  test("is the theme's color, your own, or gone", () => {
    expect(glowOf(null, "#abcdef")).toBe("#abcdef");
    expect(glowOf("#ff8800", "#abcdef")).toBe("#ff8800");
    expect(glowOf("off", "#abcdef")).toBeNull();
  });
});
