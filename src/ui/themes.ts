// The hub's themes. Each one is a full set of the page's color variables, so switching replaces everything.
// Teal, amber, rose, sky and mint keep their meaning (travel, actuated, mouse, profiles, power) in all of them.
// test/themes.test.ts measures the contrast of every one.

/** OKLCH to a hex color; too vivid ones lose color, never lightness. */
export function hexOf(l: number, c: number, h: number): string {
  for (; ; c = Math.max(0, c - 0.004)) {
    const a = c * Math.cos((h * Math.PI) / 180), b = c * Math.sin((h * Math.PI) / 180);
    const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3, M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3, S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const rgb = [4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S, -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S, -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S];
    if (c > 0 && rgb.some((x) => x < -0.002 || x > 1.002)) continue;
    return "#" + rgb.map((x) => Math.min(1, Math.max(0, x))).map((x) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055)).map((x) => Math.round(x * 255).toString(16).padStart(2, "0")).join("");
  }
}

type Lch = [l: number, c: number, h: number];
type Vars = Record<string, string>;
interface Spec { /** Hue and strength of the ground, and how much lighter or darker than usual it is. */ h: number; c: number; shift?: number; accent: Lch; /** The mat's paper: darkest, middle, lightest. */ paper: [Lch, Lch, Lch]; set?: Vars }

const alpha = (hex: string, a: number) => hex + Math.round(a * 255).toString(16).padStart(2, "0");
/** Halfway hues go the short way around. */
const between = (a: Lch, b: Lch, t: number): string => hexOf(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + ((((b[2] - a[2]) % 360) + 540) % 360 - 180) * t);

function make({ h, c, shift = 0, accent: [al, ac, ah], paper: [p1, p2, p3], set = {} }: Spec): Vars {
  const g = (l: number, k = 1) => hexOf(Math.max(0, l + shift), c * k, h);
  const sheets = [between(p1, p2, 0), between(p1, p2, 0.4), between(p1, p2, 0.85), between(p2, p3, 0.3), between(p2, p3, 0.65), between(p2, p3, 1)];
  return {
    "bg-top": g(0.195, 0.6), "bg-bottom": g(0.265, 1.2), panel: g(0.245), "panel-hi": g(0.305, 1.2), line: g(0.385, 1.3), edge: hexOf(0.68, Math.min(0.09, c * 2), h),
    text: hexOf(0.965, 0.008, h), muted: hexOf(0.85, 0.025, h), shade: g(0.15, 0.5), field: g(0.185, 0.6),
    "btn-a": g(0.385, 1.5), "btn-b": g(0.315, 1.3), "btn-c": g(0.44, 1.7), "btn-d": g(0.375, 1.5),
    accent: hexOf(al, ac, ah), "accent-soft": hexOf(Math.min(0.92, al + 0.08), ac * 0.7, ah), "on-accent": hexOf(0.2, 0.03, ah), knob: hexOf(0.56, Math.min(0.07, ac * 0.6), ah),
    "key-on-a": hexOf(0.52, Math.min(0.12, ac * 1.1), ah), "key-on-b": hexOf(0.45, Math.min(0.12, ac * 1.1), ah),
    ...Object.fromEntries(sheets.map((s, i) => [`s${i + 1}`, s])),
    g1: alpha(sheets[2], 0.3), g2: alpha(sheets[4], 0.16), g3: alpha(sheets[1], 0.26),
    ...set,
  };
}

const list = (names: string, values: string): Vars => { const v = values.split(" "); return Object.fromEntries(names.split(" ").map((n, i) => [n, v[i]])); };
const GROUND = "bg-top bg-bottom panel panel-hi line btn-a btn-b btn-c btn-d s1 s2 s3 s4 s5 s6 g1 g2 g3";
/** The four from before keep their exact grounds and mats. */
const known = (h: number, c: number, accent: Lch, ground: string, controls: Vars = {}): Vars => make({ h, c, accent, paper: [[0, 0, 0], [0, 0, 0], [0, 0, 0]], set: { ...list(GROUND, ground), ...controls } });

const SETS: [id: string, name: string, vars: Vars][] = [
  ["dusk", "Dusk", known(298, 0.04, [0.76, 0.11, 298], "#18131f #2a1f3d #231d30 #332a47 #4a3f62 #473b61 #362c4b #58497a #443860 #35285a #523a80 #75519b #9a6aa8 #c286a4 #e0a798 #9670dc5c #e2869633 #7854b43d",
    list("edge text muted shade field accent accent-soft on-accent knob key-on-a key-on-b", "#9a8dc2 #f6f2fb #d3cbe2 #0f0b16 #17121f #bda8ee #cfbff5 #191323 #7d709f #735cad #5d4895"))],
  ["tide", "Tide", known(225, 0.03, [0.83, 0.09, 200], "#0f1a21 #17303a #16252d #22363f #36525c #2b4a56 #203a45 #375d6b #2a4854 #123c52 #1a5566 #26727a #3f908a #6dae95 #abcda4 #288ca057 #96c89629 #286e9642")],
  ["ember", "Ember", known(5, 0.035, [0.81, 0.1, 40], "#1e1218 #38202a #2b1b22 #3e2a32 #5c414b #573843 #432a34 #6b4653 #533540 #46203c #6b2c49 #953f4e #bb5a50 #d98258 #ecb274 #c8505a4d #ecaa642e #96325a42")],
  ["midnight", "Midnight", known(285, 0.022, [0.8, 0.07, 285], "#121219 #1f1f2e #1e1e28 #2c2c3a #454559 #3d3d50 #2e2e3e #4c4c63 #3a3a4d #22212f #2f2d41 #3d3a55 #4d496b #5f5a83 #746e9d #6e68aa3d #8c82c81f #46468238")],
  ["infected", "Infected", make({ h: 142, c: 0.028, accent: [0.84, 0.17, 130], paper: [[0.28, 0.06, 155], [0.52, 0.13, 138], [0.82, 0.16, 118]] })],
  ["brains", "Rotten brains", make({ h: 355, c: 0.03, accent: [0.81, 0.11, 3], paper: [[0.3, 0.08, 345], [0.6, 0.13, 8], [0.78, 0.12, 122]] })],
  ["pine", "Pine", make({ h: 168, c: 0.025, accent: [0.81, 0.11, 158], paper: [[0.29, 0.05, 175], [0.46, 0.08, 160], [0.74, 0.1, 128]] })],
  ["aurora", "Aurora", make({ h: 268, c: 0.038, accent: [0.84, 0.13, 172], paper: [[0.3, 0.1, 288], [0.54, 0.11, 215], [0.84, 0.15, 160]] })],
  ["frost", "Frost", make({ h: 240, c: 0.026, accent: [0.85, 0.08, 220], paper: [[0.34, 0.07, 255], [0.6, 0.09, 232], [0.9, 0.045, 205]] })],
  ["blossom", "Blossom", make({ h: 330, c: 0.032, accent: [0.83, 0.1, 340], paper: [[0.36, 0.1, 318], [0.63, 0.14, 345], [0.89, 0.06, 20]] })],
  ["nightdrive", "Night drive", make({ h: 285, c: 0.05, accent: [0.8, 0.13, 328], paper: [[0.3, 0.14, 283], [0.54, 0.2, 322], [0.82, 0.13, 65]] })],
  ["bloodmoon", "Blood moon", make({ h: 18, c: 0.034, accent: [0.78, 0.12, 28], paper: [[0.27, 0.09, 18], [0.45, 0.16, 25], [0.68, 0.16, 45]] })],
  ["mocha", "Mocha", make({ h: 55, c: 0.02, accent: [0.83, 0.08, 72], paper: [[0.31, 0.04, 45], [0.52, 0.07, 55], [0.83, 0.06, 82]] })],
  ["graphite", "Graphite", make({ h: 260, c: 0.006, accent: [0.86, 0.02, 255], paper: [[0.33, 0.007, 260], [0.47, 0.008, 260], [0.68, 0.008, 260]] })],
  ["black", "Pitch black", make({ h: 280, c: 0.008, accent: [0.8, 0.09, 298], paper: [[0.27, 0.012, 285], [0.38, 0.014, 285], [0.52, 0.016, 285]],
    set: { "bg-top": "#000000", "bg-bottom": "#000000", panel: "#0d0d10", "panel-hi": "#18181d", field: "#050507", shade: "#000000", g1: "#00000000", g2: "#00000000", g3: "#00000000" } })],
  ["contrast", "High contrast", make({ h: 100, c: 0, accent: [0.88, 0.17, 98], paper: [[0.45, 0, 0], [0.62, 0, 0], [0.85, 0, 0]],
    set: { "bg-top": "#000000", "bg-bottom": "#000000", panel: "#000000", "panel-hi": "#101010", line: "#5c5c5c", edge: "#ffffff", text: "#ffffff", muted: "#ededed", field: "#000000", shade: "#3d3d3d", "btn-a": "#262626", "btn-b": "#1a1a1a", "btn-c": "#4a4a4a", "btn-d": "#3a3a3a", g1: "#00000000", g2: "#00000000", g3: "#00000000" } })],
];

export type ThemeId = string;
export const THEMES: readonly { id: ThemeId; name: string }[] = SETS.map(([id, name]) => ({ id, name }));
const named = (vars: Vars): Vars => Object.fromEntries(Object.entries(vars).map(([k, v]) => [`--${k}`, v]));
const BY_ID = new Map(SETS.map(([id, , vars]) => [id, named(vars)]));
export const isTheme = (id: unknown): id is ThemeId => typeof id === "string" && (id === "custom" || BY_ID.has(id));

/** A theme of your own: a background and a highlight. Everything else is worked out from these two. */
export interface Custom { ground: string; accent: string }
export const DEFAULT_CUSTOM: Custom = { ground: "#1f2733", accent: "#7cc4ff" };
export function customVars({ ground, accent }: Custom): Vars {
  const [gl, gc, gh] = lchOf(ground), [al, ac, ah] = lchOf(accent);
  // The background stays dark enough to read on, and the highlight light enough to be seen on it.
  const shift = Math.min(0.03, Math.max(-0.17, gl - 0.25)), c = Math.min(0.055, gc * 0.6);
  return named(make({ h: gh, c, shift, accent: [Math.min(0.9, Math.max(0.78, al)), Math.min(0.2, ac), ah],
    paper: [[0.3 + shift, c, gh], [0.46 + shift, c * 1.1, gh], [0.66, c, gh]] }));
}
export const themeVars = (id: ThemeId, custom: Custom = DEFAULT_CUSTOM): Vars => (id === "custom" ? customVars(custom) : BY_ID.get(id) ?? BY_ID.get("graphite")!);

// ---- the desk: its color can be chosen apart from the theme

/** null = like the theme, a theme's id = that theme's desk, "#rrggbb" = your own color. */
export type DeskChoice = ThemeId | null;
const SHEETS = ["--s1", "--s2", "--s3", "--s4", "--s5", "--s6"];
export const isColor = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
export const isDesk = (v: unknown): v is DeskChoice => v === null || isTheme(v) || isColor(v);

function lchOf(hex: string): Lch {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, Math.hypot(A, B), (Math.atan2(B, A) * 180) / Math.PI];
}
/** The desk's six shades. A color of your own is spread from dark to light, never so dark that a black keyboard disappears on it. */
export function deskVars(desk: string, custom?: Custom): Vars {
  if (!isColor(desk)) { const v = themeVars(desk, custom); return Object.fromEntries(SHEETS.map((k) => [k, v[k]])); }
  const [l, c, h] = lchOf(desk), mid = Math.min(0.7, Math.max(0.46, l));
  return Object.fromEntries(SHEETS.map((k, i) => [k, hexOf(mid + [-0.17, -0.09, -0.02, 0.06, 0.13, 0.21][i], c * [0.7, 0.85, 1, 1, 0.9, 0.7][i], h)]));
}
export const lookVars = (theme: ThemeId, desk: DeskChoice, custom?: Custom): Vars => ({ ...themeVars(theme, custom), ...(desk === null ? {} : deskVars(desk, custom)) });

// ---- the small link in the corner

const luminance = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** The theme's highlight, kept quiet: a few tones lighter than a dark background or deeper than a bright one, and no more than reading it takes. */
export function quietTone(ground: string, accent: string): string {
  const [gl] = lchOf(ground), [, c, h] = lchOf(accent), step = gl < 0.6 ? 0.01 : -0.01, back = luminance(ground);
  for (let l = gl; ; l += step) {
    const tone = hexOf(Math.min(1, Math.max(0, l)), Math.min(0.09, c * 0.7), h), [hi, lo] = [luminance(tone), back].sort((a, b) => b - a);
    if ((hi + 0.05) / (lo + 0.05) >= 4.6 || l < 0 || l > 1) return tone;
  }
}

// ---- the glow under the devices

/** null = the theme's highlight, "#rrggbb" = your own color, "off" = none. */
export type GlowChoice = string | null;
export const glowOf = (glow: GlowChoice, accent: string): string | null => (glow === "off" ? null : glow ?? accent);

/** Puts theme, desk and glow on the page. */
export function applyLook(look: { mat: ThemeId; desk: DeskChoice; custom?: Custom; glow?: GlowChoice }, on: HTMLElement = document.documentElement) {
  const vars = lookVars(look.mat, look.desk, look.custom), glow = glowOf(look.glow ?? null, vars["--accent"]);
  for (const [k, v] of Object.entries({ ...vars, "--glow-color": glow ?? "transparent", "--quiet": quietTone(vars["--bg-top"], vars["--accent"]) })) on.style.setProperty(k, v);
  on.dataset.theme = look.mat;
  on.toggleAttribute("data-no-glow", glow === null);
}
