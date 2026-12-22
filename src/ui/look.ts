// Everything the user chose about how the hub looks, checked before it is used.
import { DEFAULT_CUSTOM, isColor, isDesk, isTheme, type Custom, type DeskChoice, type GlowChoice, type ThemeId } from "./themes.ts";

export interface Look {
  /** The theme; it kept its name from when it was the desk mat, so that saved choices still count. */
  mat: ThemeId;
  /** The two colors behind the theme "custom". */
  custom: Custom;
  desk: DeskChoice;
  glow: GlowChoice;
  photos: boolean;
  /** Percent. Layouts move out of the way as it grows. */
  textSize: number;
  /** Heavier letters. */
  bold: boolean;
  /** No movement. */
  calm: boolean;
  /** The bar with the devices is out. */
  rail: boolean;
  /** The keyboard tab that was open. */
  tab: string | null;
  /** Colors picked for device photos, by device name. */
  colors: Record<string, string>;
}
export const TEXT_MIN = 80, TEXT_MAX = 200, TEXT_STEP = 10;
export const DEFAULT_LOOK: Look = { mat: "graphite", custom: DEFAULT_CUSTOM, desk: null, glow: null, photos: true, textSize: 100, bold: false, calm: false, rail: true, tab: null, colors: {} };

const object = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : {});
/** Takes over every valid choice; a bad one falls back alone. */
export function lookFrom(raw: unknown): Look {
  const r = object(raw), d = DEFAULT_LOOK, c = object(r.custom), size = Number(r.textSize);
  const yes = (v: unknown, otherwise: boolean) => (typeof v === "boolean" ? v : otherwise), color = (v: unknown, otherwise: string) => (isColor(v) ? v : otherwise);
  return {
    mat: isTheme(r.mat) ? r.mat : d.mat,
    custom: { ground: color(c.ground, d.custom.ground), accent: color(c.accent, d.custom.accent) },
    desk: isDesk(r.desk) ? r.desk : d.desk,
    glow: r.glow === "off" || isColor(r.glow) ? r.glow : d.glow,
    photos: yes(r.photos, d.photos),
    textSize: typeof r.textSize === "number" && Number.isFinite(size) ? Math.min(TEXT_MAX, Math.max(TEXT_MIN, Math.round(size / TEXT_STEP) * TEXT_STEP)) : d.textSize,
    bold: yes(r.bold, d.bold), calm: yes(r.calm, d.calm), rail: yes(r.rail, d.rail),
    tab: typeof r.tab === "string" ? r.tab : d.tab,
    colors: Object.fromEntries(Object.entries(object(r.colors)).filter((e): e is [string, string] => typeof e[1] === "string")),
  };
}
