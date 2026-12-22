// Webcams of any brand. A camera tells Windows which settings it has and how far they go, so the hub shows exactly those.
export interface Range { min: number; max: number; step: number }
export type Capabilities = Partial<Record<string, Range | string[] | string>>;
export type Settings = Partial<Record<string, number | string>>;
export type CameraGroup = "Frame" | "Picture" | "Light" | "Color" | "Focus";
export interface CameraControl extends Range { id: string; label: string; group: CameraGroup; value: number; unit: string; /** The camera sets it by itself at the moment. */ locked: boolean }
export interface CameraMode { id: string; label: string; on: boolean; group: CameraGroup }

export function cameraFrom(label: string): { name: string; usb: { vendorId: number; productId: number } | null; virtual: boolean } {
  const m = /^(.*?)\s*\(([0-9a-f]{4}):([0-9a-f]{4})\)$/i.exec(label), name = (m?.[1] ?? label).trim() || "Camera";
  return { name, usb: m ? { vendorId: parseInt(m[2], 16), productId: parseInt(m[3], 16) } : null, virtual: !m && /virtual|obs|nvidia broadcast|snap camera|droidcam|ndi/i.test(name) };
}

const LIST: [id: string, label: string, group: CameraGroup, unit: string, mode?: string][] = [
  ["zoom", "Zoom", "Frame", ""], ["pan", "Left and right", "Frame", ""], ["tilt", "Up and down", "Frame", ""],
  ["brightness", "Brightness", "Picture", ""], ["contrast", "Contrast", "Picture", ""], ["saturation", "Saturation", "Picture", ""], ["sharpness", "Sharpness", "Picture", ""],
  ["exposureTime", "Exposure time", "Light", "", "exposureMode"], ["exposureCompensation", "Exposure correction", "Light", ""], ["iso", "Sensitivity (ISO)", "Light", "", "exposureMode"],
  ["colorTemperature", "Color temperature", "Color", "K", "whiteBalanceMode"], ["focusDistance", "Focus distance", "Focus", "", "focusMode"],
];
const MODES: [id: string, label: string, group: CameraGroup][] = [["focusMode", "Focus by itself", "Focus"], ["exposureMode", "Exposure by itself", "Light"], ["whiteBalanceMode", "White balance by itself", "Color"]];
const rangeOf = (c: Capabilities, id: string): Range | null => { const r = c[id]; return typeof r === "object" && !Array.isArray(r) && r.max > r.min ? r : null; };
const automatic = (now: Settings, mode: string) => now[mode] === "continuous" || now[mode] === "single-shot";

export const cameraControls = (c: Capabilities, now: Settings): CameraControl[] => LIST.flatMap(([id, label, group, unit, mode]) => {
  const r = rangeOf(c, id); if (!r) return [];
  return [{ id, label, group, unit, min: r.min, max: r.max, step: r.step || (r.max - r.min) / 100, value: typeof now[id] === "number" ? now[id] as number : r.min, locked: !!mode && Array.isArray(c[mode]) && automatic(now, mode) }];
});
export const modesOf = (c: Capabilities, now: Settings): CameraMode[] => MODES.filter(([id]) => Array.isArray(c[id]) && c[id].includes("continuous") && c[id].includes("manual")).map(([id, label, group]) => ({ id, label, group, on: automatic(now, id) }));

/** One change, brought into the camera's range and onto its steps. */
export function constraintFor(c: Capabilities, id: string, value: number | boolean): MediaTrackConstraints | null {
  if (typeof value === "boolean") return MODES.some(([m]) => m === id) && Array.isArray(c[id]) ? { advanced: [{ [id]: value ? "continuous" : "manual" }] } as MediaTrackConstraints : null;
  const r = LIST.some(([l]) => l === id) ? rangeOf(c, id) : null; if (!r || !Number.isFinite(value)) return null;
  const on = r.step ? r.min + Math.round((value - r.min) / r.step) * r.step : value;
  return { advanced: [{ [id]: Math.round(Math.min(r.max, Math.max(r.min, on)) * 1e6) / 1e6 }] } as MediaTrackConstraints;
}
const SIZES: [number, number][] = [[3840, 2160], [2560, 1440], [1920, 1080], [1280, 720], [640, 480]];
export const sizesOf = (c: Capabilities): [number, number][] => { const w = c.width as Range | undefined, h = c.height as Range | undefined; return w && h ? SIZES.filter(([x, y]) => x <= w.max && y <= h.max) : []; };
