// Settings of other brands, through OpenMouse's open-source drivers. The hub shows only what a device
// reports and its driver can set, and always reads the device again after a change.
import type { MouseLighting, MouseStatus } from "@openmouse/protocol/drivers";
import type { KeyboardStatus } from "@openmouse/keyboard-protocol/drivers";

/** Controls of one `group` are shown together; without one they are plain settings. */
export type GenericControl = { group?: string } & (
  | { id: string; kind: "steps"; label: string; value: number; values: number[]; unit: string }
  | { id: string; kind: "slider"; label: string; value: number; min: number; max: number; step: number; unit: string }
  | { id: string; kind: "toggle"; label: string; value: boolean }
  | { id: string; kind: "choice"; label: string; value: string; options: [string, string][]; /** The only left click: it can't be changed. */ locked?: boolean }
  | { id: string; kind: "color"; label: string; value: string });
export interface GenericSettings { controls: GenericControl[]; facts: string[]; note: string | null }

export interface GenericClient {
  open?(): Promise<void>;
  close?(): Promise<void>;
  readStatus(): Promise<unknown>;
  setPollingRate?(hz: number): Promise<unknown>; setDpi?(dpi: number): Promise<unknown>; setActiveDpiStage?(n: number): Promise<unknown>;
  setLiftOffDistance?(d: string): Promise<unknown>; setMotionSync?(on: boolean): Promise<unknown>; setAngleSnapping?(on: boolean): Promise<unknown>;
  setRippleControl?(on: boolean): Promise<unknown>; setDebounceTime?(ms: number): Promise<unknown>; setBrightness?(v: number): Promise<unknown>;
  setDpiStageValue?(stage: number, dpi: number): Promise<unknown>; setDpiStageCount?(count: number): Promise<unknown>; setAngleTuning?(degrees: number): Promise<unknown>;
  setButtonMapping?(button: string, action: string): Promise<unknown>; setLighting?(l: MouseLighting): Promise<unknown>;
  setLongRangeMode?(on: boolean): Promise<unknown>; setPerformanceMode?(on: boolean): Promise<unknown>; setHyperMode?(on: boolean): Promise<unknown>; setTurboMode?(on: boolean): Promise<unknown>;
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

type Buttons = Pick<MouseStatus, "buttonMappings" | "buttonOptions" | "fixedButtons">;
const isLeft = (action: string | undefined) => /^(mouse )?left( (mouse )?(click|button))?$/i.test(action?.trim() ?? "");
const leftIsFixed = (s: Buttons) => (s.fixedButtons ?? []).some(isLeft);
/** Would a button still click left after this change? Without one, a mouse can't be used to undo anything. */
export function keepsLeftClick(s: Buttons, button: string, action: string): boolean {
  return leftIsFixed(s) || Object.values({ ...s.buttonMappings, [button]: action }).some(isLeft);
}
function buttons(s: Buttons): GenericControl[] {
  const map = s.buttonMappings ?? {}, all = s.buttonOptions ?? [];
  // Drivers name actions differently. If none of the buttons is clearly the left click, the hub leaves them alone.
  if (!all.length || (!leftIsFixed(s) && !Object.values(map).some(isLeft))) return [];
  return Object.entries(map).filter(([b]) => !s.fixedButtons?.includes(b)).map(([b, now]) => ({
    id: `button:${b}`, group: "Buttons", kind: "choice", label: b[0].toUpperCase() + b.slice(1), value: now,
    options: [...(all.includes(now) ? [] : [now]), ...all].map((o) => [o, o] as [string, string]), locked: !keepsLeftClick(s, b, ""),
  }));
}
const zones = (s: MouseStatus) => s.lightingZones?.length ? s.lightingZones : s.lighting ? [s.lighting] : [];
function lights(s: MouseStatus): GenericControl[] {
  return zones(s).flatMap((l, i): GenericControl[] => {
    if (l.writeOnly || !l.mode || !l.modes.length) return []; // it can't say what it is set to
    const group = "Lighting", name = zones(s).length > 1 ? `${l.zone}: ` : "";
    const out: GenericControl[] = [{ id: `light:${i}:mode`, group, kind: "choice", label: `${name}Effect`, value: l.mode, options: l.modes.map((m) => [m, m]) }];
    if (l.color && /^#[0-9a-f]{6}$/i.test(l.color) && l.colorModes.includes(l.mode)) out.push({ id: `light:${i}:color`, group, kind: "color", label: `${name}Color`, value: l.color.toLowerCase() });
    const levels = [...(l.brightnessLevels ?? [])].sort((a, b) => a - b);
    if (typeof l.brightness === "number" && levels.length > 1 && levels.length <= 12 && levels.includes(l.brightness)) out.push({ id: `light:${i}:brightness`, group, kind: "steps", label: `${name}Brightness`, value: l.brightness, values: levels, unit: "" });
    return out;
  });
}

export function genericMouse(s: MouseStatus, c: GenericClient): GenericSettings {
  const ui = s.ui ?? {}, out: GenericControl[] = [];
  const done = { controls: out, facts: facts(s as never), note: ui.statusNote ?? null };
  if (ui.settingsReady === false) return done;
  if (c.setPollingRate && !ui.pollingReadOnly && !ui.hidePollingCard) out.push(...polling(s));
  const e = ui.dpiStageEditor, stages = s.dpiStages ?? [], canEdit = !!c.setDpiStageValue && !!e && stages.length > 0;
  if (c.setDpi && !ui.hideSingleDpi && s.dpi > 0 && !canEdit) {
    // Without limits from the driver, stay in a range every current gaming sensor has.
    out.push({ id: "dpi", kind: "slider", label: "DPI", value: s.dpi, min: e?.minDpi ?? 100, max: e?.maxDpi ?? Math.max(12000, s.dpi), step: e?.stepDpi ?? 50, unit: "DPI" });
  }
  if (c.setActiveDpiStage && stages.length > 1 && s.activeDpiStage !== undefined && stages[s.activeDpiStage] !== undefined) {
    out.push({ id: "stage", kind: "choice", label: "Active DPI stage", value: String(s.activeDpiStage), options: stages.map((d, i) => [String(i), `Stage ${i + 1}: ${d}`]) });
  }
  if (canEdit) {
    out.push(...stages.map((d, i): GenericControl => {
      const id = `stage:${i}`, label = `Stage ${i + 1} DPI`, l = e.stageLimits?.[i] ?? e;
      return e.dpiValues ? { id, kind: "choice", label, value: String(d), options: [...new Set([...e.dpiValues, d])].sort((a, b) => a - b).map((v) => [String(v), String(v)]) }
        : { id, kind: "slider", label, value: d, min: l.minDpi, max: l.maxDpi, step: l.stepDpi, unit: "DPI" };
    }));
    if (c.setDpiStageCount && e.countEditable !== false && e.maxStages > 1) out.push({ id: "stages", kind: "steps", label: "Number of stages", value: stages.length, values: Array.from({ length: e.maxStages }, (_, i) => i + 1), unit: "" });
  }
  if (c.setLiftOffDistance && s.liftOffDistance) {
    const levels = s.supportedLiftOffDistances ?? (["Low", "Medium", "High"] as const).filter((l) => l !== "Low" || !ui.hideLodLow);
    out.push({ id: "lod", kind: "choice", label: "Lift-off distance", value: s.liftOffDistance, options: levels.map((l) => [l, l]) });
  }
  if (c.setAngleTuning && typeof s.angleTuning === "number" && ui.angleTuningWritable !== false) {
    out.push({ id: "angle", kind: "slider", label: "Sensor angle", value: s.angleTuning, min: ui.angleTuningRange?.min ?? -30, max: ui.angleTuningRange?.max ?? 30, step: 1, unit: "°" });
  }
  const flag = (id: string, label: string, value: boolean | null | undefined, setter: unknown, hidden?: boolean) => {
    if (typeof value === "boolean" && setter && !hidden) out.push({ id, kind: "toggle", label, value });
  };
  flag("motionSync", "Motion Sync", s.motionSync, c.setMotionSync, ui.hideMotionSync);
  flag("angleSnapping", "Angle snapping", s.angleSnapping, c.setAngleSnapping, ui.hideAngleSnapping);
  flag("ripple", "Ripple control", s.rippleControl, c.setRippleControl, ui.hideRippleControl);
  flag("longRange", "Long distance mode", s.longRangeMode, c.setLongRangeMode);
  flag("performance", "Performance mode", s.performanceMode, c.setPerformanceMode);
  flag("hyper", "Hyper mode", s.hyperMode, c.setHyperMode);
  flag("turbo", "Turbo mode", s.turboMode, c.setTurboMode);
  if (c.setDebounceTime && typeof s.debounceMs === "number" && s.debounceMs <= 30) {
    out.push({ id: "debounce", kind: "slider", label: "Click debounce", value: s.debounceMs, min: 0, max: 30, step: 1, unit: "ms" });
  }
  if (c.setButtonMapping) out.push(...buttons(s));
  if (c.setLighting && !ui.hideAdvancedLighting) out.push(...lights(s));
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

/** Sends one changed control to the device. `status` is what it last reported; buttons and lights can't be changed without it. */
export async function applyGeneric(c: GenericClient, id: string, value: string, checked: boolean, status: unknown = null): Promise<void> {
  const number = () => {
    if (value.trim() === "" || !Number.isFinite(Number(value))) throw new Error("Type a number first.");
    return Number(value);
  };
  const [what, which, part] = id.split(":"), s = status as MouseStatus | null;
  if (what === "stage" && which) { await c.setDpiStageValue!(Number(which), number()); return; }
  if (what === "button") {
    const button = id.slice(7);
    if (!s || !keepsLeftClick(s, button, value)) throw new Error("That would leave no button with a left click, so nothing was changed.");
    await c.setButtonMapping!(button, value); return;
  }
  if (what === "light") {
    const now = s && zones(s)[Number(which)];
    if (!now) throw new Error("The hub does not know that light.");
    await c.setLighting!({ ...now, ...(part === "mode" ? { mode: value as MouseLighting["mode"] } : part === "color" ? { color: value } : { brightness: number() }) }); return;
  }
  switch (id) {
    case "stages": await c.setDpiStageCount!(number()); return;
    case "angle": await c.setAngleTuning!(number()); return;
    case "longRange": await c.setLongRangeMode!(checked); return;
    case "performance": await c.setPerformanceMode!(checked); return;
    case "hyper": await c.setHyperMode!(checked); return;
    case "turbo": await c.setTurboMode!(checked); return;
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
