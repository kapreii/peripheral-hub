// Game controllers of any brand: which are there, and what the stick tests work out.
import type { RawHid } from "../core/all-devices.ts";

export interface Controller { id: string; brand: string; name: string; vendorId: number; productId: number }
const MAKERS: Record<number, string> = { 0x045e: "Xbox", 0x054c: "PlayStation", 0x057e: "Nintendo", 0x2dc8: "8BitDo", 0x044f: "Thrustmaster", 0x046d: "Logitech", 0x1532: "Razer", 0x20d6: "PowerA", 0x0e6f: "PDP", 0x24c6: "PowerA", 0x0f0d: "HORI", 0x28de: "Valve", 0x3537: "GameSir", 0x2563: "Flydigi", 0x04b4: "Flydigi", 0x1038: "SteelSeries", 0x146b: "Nacon", 0x3285: "Nacon", 0x2f24: "Victrix", 0x0c12: "Zeroplus" };
const hex4 = (n: number) => n.toString(16).padStart(4, "0");

/** Usage 4 is a joystick, 5 a gamepad. Analog keyboards report a gamepad too; what is a keyboard or a mouse (6, 2) stays one. */
export function controllersFrom(raw: readonly RawHid[]): Controller[] {
  const out = new Map<string, Controller>(), idOf = (d: RawHid) => `${hex4(d.vendorId)}:${hex4(d.productId)}`, typed = new Set(raw.filter((d) => d.usagePage === 1 && (d.usage === 2 || d.usage === 6)).map(idOf));
  for (const d of raw) {
    if (d.usagePage !== 1 || (d.usage !== 4 && d.usage !== 5)) continue;
    const id = idOf(d); if (out.has(id) || typed.has(id)) continue;
    const brand = MAKERS[d.vendorId] ?? "", said = d.product.replace(/[\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim(), name = brand && said.toLowerCase().startsWith(brand.toLowerCase()) ? said.slice(brand.length).trim() : said;
    out.set(id, { id, brand, name: name || "Controller", vendorId: d.vendorId, productId: d.productId });
  }
  return [...out.values()];
}
/** The browser's name carries the ids, except for XInput controllers: those are the ones that are left. */
export function padFor(c: Controller, pads: readonly (Gamepad | null)[]): Gamepad | null {
  const all = pads.filter((p): p is Gamepad => !!p?.connected), ids = (p: Gamepad) => /vendor: ([0-9a-f]{4}) product: ([0-9a-f]{4})/i.exec(p.id);
  return all.find((p) => { const m = ids(p); return m && `${m[1]}:${m[2]}`.toLowerCase() === c.id; }) ?? (c.vendorId === 0x054c || c.vendorId === 0x057e ? null : all.find((p) => /xinput/i.test(p.id)) ?? null);
}
export type PadKind = "xbox" | "playstation" | "nintendo";
export const padKind = (id: string): PadKind => (/vendor: 054c|dualsense|dualshock|playstation|\bps[345]\b/i.test(id) ? "playstation" : /vendor: 057e|nintendo|pro controller|joy-con/i.test(id) ? "nintendo" : "xbox");

export type Point = [x: number, y: number];
/** How far a stick rests from its middle. null while it is being moved, or when it reads exactly 0 (Windows hides small offsets for some). */
export function driftOf(rest: readonly Point[]): number | null {
  if (rest.length < 2) return null;
  const span = (i: 0 | 1) => Math.max(...rest.map((p) => p[i])) - Math.min(...rest.map((p) => p[i])); if (span(0) > 0.05 || span(1) > 0.05) return null;
  const mean = (i: 0 | 1) => rest.reduce((n, p) => n + p[i], 0) / rest.length, far = Math.hypot(mean(0), mean(1));
  return far === 0 ? null : far;
}
/** How far the edge of a full turn is from a circle, in percent, and how much of the turn was seen. */
export function roundness(points: readonly Point[]): { average: number | null; turn: number } {
  const N = 48, far = new Array<number>(N).fill(0);
  for (const [x, y] of points) { const r = Math.hypot(x, y); if (r < 0.5) continue; const i = Math.floor(((Math.atan2(y, x) + Math.PI) / (2 * Math.PI)) * N) % N; far[i] = Math.max(far[i], r); }
  const seen = far.filter((r) => r > 0); if (!seen.length) return { average: null, turn: 0 };
  return { average: Math.round((seen.reduce((n, r) => n + Math.abs(r - 1), 0) / seen.length) * 1000) / 10, turn: seen.length / N };
}
