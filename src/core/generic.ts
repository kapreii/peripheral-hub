// Settings of other brands, through OpenMouse's open-source drivers. The hub shows only what a device
// reports and its driver can set, and always reads the device again after a change.
import type { MouseStatus } from "@openmouse/protocol/drivers";
import type { KeyboardStatus } from "@openmouse/keyboard-protocol/drivers";

export type GenericControl =
  | { id: string; kind: "steps"; label: string; value: number; values: number[]; unit: string }
  | { id: string; kind: "slider"; label: string; value: number; min: number; max: number; step: number; unit: string }
  | { id: string; kind: "toggle"; label: string; value: boolean }
  | { id: string; kind: "choice"; label: string; value: string; options: [string, string][] };
export interface GenericSettings { controls: GenericControl[]; facts: string[]; note: string | null }

export interface GenericClient {
  open?(): Promise<void>;
  close?(): Promise<void>;
  readStatus(): Promise<unknown>;
  setPollingRate?(hz: number): Promise<unknown>; setDpi?(dpi: number): Promise<unknown>; setActiveDpiStage?(n: number): Promise<unknown>;
  setLiftOffDistance?(d: string): Promise<unknown>; setMotionSync?(on: boolean): Promise<unknown>; setAngleSnapping?(on: boolean): Promise<unknown>;
  setRippleControl?(on: boolean): Promise<unknown>; setDebounceTime?(ms: number): Promise<unknown>; setBrightness?(v: number): Promise<unknown>;
  setLightingEffect?(id: string): Promise<unknown>; setActiveProfile?(slot: number): Promise<unknown>;
}

const facts = (s: { batteryPercent?: number | null; batteryState?: string; firmware?: string[]; firmwareVersion?: string | null }) => {
  const out: string[] = [];
  if (typeof s.batteryPercent === "number") out.push(`Battery ${s.batteryPercent}%${s.batteryState?.startsWith("Charging") ? ", charging" : ""}`);
  const fw = s.firmwareVersion ?? s.firmware?.filter(Boolean).join(", ");
  if (fw) out.push(`Firmware ${fw}`);
  return out;
};
const polling = (s: { pollingRateHz?: number | null; supportedPollingRates?: readonly number[] }): GenericControl[] => {
  const values = [...(s.supportedPollingRates ?? [])].sort((a, b) => a - b);
  return s.pollingRateHz && values.length > 1 && values.includes(s.pollingRateHz)
    ? [{ id: "polling", kind: "steps", label: "Polling rate", value: s.pollingRateHz, values, unit: " Hz" }] : [];
};

export function genericMouse(s: MouseStatus, c: GenericClient): GenericSettings {
  const ui = s.ui ?? {}, out: GenericControl[] = [];
  const done = { controls: out, facts: facts(s as never), note: ui.statusNote ?? null };
  if (ui.settingsReady === false) return done;
  if (c.setPollingRate && !ui.pollingReadOnly && !ui.hidePollingCard) out.push(...polling(s));
  if (c.setDpi && !ui.hideSingleDpi && s.dpi > 0) {
    const e = ui.dpiStageEditor;
    // Without limits from the driver, stay in a range every current gaming sensor has.
    out.push({ id: "dpi", kind: "slider", label: "DPI", value: s.dpi, min: e?.minDpi ?? 100, max: e?.maxDpi ?? Math.max(12000, s.dpi), step: e?.stepDpi ?? 50, unit: "DPI" });
  }
  if (c.setActiveDpiStage && s.dpiStages && s.dpiStages.length > 1 && s.activeDpiStage !== undefined && s.dpiStages[s.activeDpiStage] !== undefined) {
    out.push({ id: "stage", kind: "choice", label: "Active DPI stage", value: String(s.activeDpiStage), options: s.dpiStages.map((d, i) => [String(i), `Stage ${i + 1}: ${d}`]) });
  }
  if (c.setLiftOffDistance && s.liftOffDistance) {
    const levels = s.supportedLiftOffDistances ?? (["Low", "Medium", "High"] as const).filter((l) => l !== "Low" || !ui.hideLodLow);
    out.push({ id: "lod", kind: "choice", label: "Lift-off distance", value: s.liftOffDistance, options: levels.map((l) => [l, l]) });
  }
  const flag = (id: string, label: string, value: boolean | null | undefined, setter: unknown, hidden?: boolean) => {
    if (typeof value === "boolean" && setter && !hidden) out.push({ id, kind: "toggle", label, value });
  };
  flag("motionSync", "Motion Sync", s.motionSync, c.setMotionSync, ui.hideMotionSync);
  flag("angleSnapping", "Angle snapping", s.angleSnapping, c.setAngleSnapping, ui.hideAngleSnapping);
  flag("ripple", "Ripple control", s.rippleControl, c.setRippleControl, ui.hideRippleControl);
  if (c.setDebounceTime && typeof s.debounceMs === "number" && s.debounceMs <= 30) {
    out.push({ id: "debounce", kind: "slider", label: "Click debounce", value: s.debounceMs, min: 0, max: 30, step: 1, unit: "ms" });
  }
  return done;
}

export function genericKeyboard(s: KeyboardStatus, c: GenericClient): GenericSettings {
  const ui = s.ui ?? {}, out: GenericControl[] = [];
  const done = { controls: out, facts: facts(s as never), note: ui.statusNote ?? null };
  if (ui.settingsReady === false) return done;
  if (c.setPollingRate) out.push(...polling(s));
  if (c.setActiveProfile && s.activeProfile !== null && (s.profileCount ?? 0) > 1) {
    out.push({ id: "profile", kind: "choice", label: "Profile", value: String(s.activeProfile), options: Array.from({ length: s.profileCount! }, (_, i) => [String(i), s.profileNames[i] ?? `Profile ${i + 1}`]) });
  }
  if (c.setBrightness && s.brightness) out.push({ id: "brightness", kind: "slider", label: "Brightness", ...s.brightness, step: 1, unit: "" });
  if (c.setLightingEffect && s.lightingEffects?.length && s.lightingEffect) {
    out.push({ id: "effect", kind: "choice", label: "Lighting effect", value: s.lightingEffect, options: s.lightingEffects.map((e) => [e.id, e.label]) });
  }
  return done;
}

/** Sends one changed control to the device. */
export async function applyGeneric(c: GenericClient, id: string, value: string, checked: boolean): Promise<void> {
  const number = () => {
    if (value.trim() === "" || !Number.isFinite(Number(value))) throw new Error("Type a number first.");
    return Number(value);
  };
  switch (id) {
    case "polling": await c.setPollingRate!(number()); return;
    case "dpi": await c.setDpi!(number()); return;
    case "stage": await c.setActiveDpiStage!(number()); return;
    case "debounce": await c.setDebounceTime!(number()); return;
    case "brightness": await c.setBrightness!(number()); return;
    case "profile": await c.setActiveProfile!(number()); return;
    case "lod": await c.setLiftOffDistance!(value); return;
    case "effect": await c.setLightingEffect!(value); return;
    case "motionSync": await c.setMotionSync!(checked); return;
    case "angleSnapping": await c.setAngleSnapping!(checked); return;
    case "ripple": await c.setRippleControl!(checked); return;
    default: throw new Error("The hub does not know that setting.");
  }
}

/** The interface of `device` its driver rates best, or null when no driver takes any of them. */
export function bestInterface(all: readonly HIDDevice[], device: { vendorId: number; productId: number }, score: (d: HIDDevice) => number): HIDDevice | null {
  const mine = all.filter((d) => d.vendorId === device.vendorId && d.productId === device.productId).map((d) => ({ d, s: score(d) }));
  mine.sort((a, b) => b.s - a.s);
  return mine[0]?.s > 0 ? mine[0].d : null;
}
