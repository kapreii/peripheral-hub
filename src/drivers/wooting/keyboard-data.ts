import {
  wootingRgbEffectDefaults,
  type WootingActuationProfile, type WootingAkcProfile, type WootingFullRapidTriggerProfile, type WootingRgbCore, type WootingRgbEffect,
} from "@openmouse/keyboard-protocol/wooting";
import type { KeyboardStatus } from "@openmouse/keyboard-protocol/drivers";
import type { GlobalSettings } from "./ops.ts";
import { rgb565ToHex } from "../../ui/keyboard-actions.ts";
import type { AkcEntry, AkcKind, KeyboardData, RtKey } from "../../ui/keyboard-view.ts";

export interface KeyboardReads {
  status: KeyboardStatus;
  perKeyActuation?: WootingActuationProfile | null;
  perKeyRapid?: WootingFullRapidTriggerProfile | null;
  akc?: WootingAkcProfile | null;
  rgbCore?: WootingRgbCore | null;
  /** RGB565 of the colour most keys use. */
  rgbColor?: number | null;
  /** The 6 x 21 color grid, RGB565. */
  colors?: number[][] | null;
  global?: GlobalSettings | null;
  layers?: (number[][] | null)[] | null;
  layerNote?: string | null;
}

const KINDS: readonly AkcKind[] = ["rappySnappy", "socd", "dks", "modTap", "toggleKey"];
/** ARM "Static" = base brightness + one analogBomb layer at 127 (OpenMouse capture). */
const STATIC_BOMB = 127;

function isStatic(layers: readonly WootingRgbEffect[] | null): boolean {
  return !layers || layers.length === 0
    || (layers.length === 1 && layers[0].kind === "analogBomb" && (layers[0] as { baseBrightness: number }).baseBrightness === STATIC_BOMB);
}

/** Everything the keyboard section shows, from the driver's reads. Unread parts stay null. */
export function keyboardData(r: KeyboardReads): KeyboardData {
  const fields = r.status.analogProfile?.profileFields ?? [];
  const actuation: Record<number, number> = {};
  for (const o of r.perKeyActuation?.overrides ?? []) actuation[o.key] = o.actuationMm;

  const rapid: Record<number, RtKey> = {};
  for (const g of r.perKeyRapid?.groups ?? []) {
    const enabled = g.enabled ?? g.config !== null;
    for (const key of g.keys) {
      rapid[key] = { enabled, sensitivityMm: g.config?.primarySensitivityMm ?? null, continuous: g.config?.continuousMode ?? false,
        ...(g.config?.secondarySensitivityMm ? { releaseMm: g.config.secondarySensitivityMm } : {}) };
    }
  }

  const akc: AkcEntry[] | null = r.akc
    ? r.akc.combos.filter((c) => (KINDS as readonly string[]).includes(c.kind)).map((c) => ({
      kind: c.kind as AkcKind, key: c.keyIndex, layer: c.layer, secondaryKey: c.secondaryKeyIndex,
      socdMode: c.socdMode, inputBoth: c.inputBothWhenBottomedOut,
    }))
    : null;

  const rgb = r.rgbCore
    ? {
      brightness: r.rgbCore.base ? Math.round((r.rgbCore.base.brightness / 255) * 100) : null,
      effect: isStatic(r.rgbCore.layers) ? "static" : r.rgbCore.layers![0].kind,
      color: r.rgbColor ? rgb565ToHex(r.rgbColor) : null,
    }
    : null;

  const colors: Record<number, string> = {};
  r.colors?.forEach((row, y) => row.forEach((c, x) => { colors[(y << 5) | x] = rgb565ToHex(c); }));

  return {
    colors: r.colors ? colors : null,
    effectLayer: (r.rgbCore?.layers?.[0] as never) ?? null,
    global: r.global ?? null,
    // KBase field 6; protobuf omits it at 0.
    tickRate: r.status.analogProfile ? (fields.find((f) => f.field === 6)?.value ?? 0) as 0 | 1 | 2 : null,
    baseActuationMm: r.status.analogProfile?.actuationMm ?? null,
    actuation,
    rapid,
    baseRapidEnabled: fields.find((f) => f.field === 3) ? fields.find((f) => f.field === 3)!.value === 1 : null,
    // Field 4 = RT sensitivity, raw 16384 + mm * 4096.
    baseRapidSensitivityMm: fields.find((f) => f.field === 4) ? Math.round(((fields.find((f) => f.field === 4)!.value - 16384) / 4096) * 100) / 100 : null,
    layers: r.layers ?? null,
    layerNote: r.layerNote ?? null,
    akc,
    rgb,
    profileNames: r.status.profileNames,
    activeProfile: r.status.activeProfile,
    // KBase field 5 = Wootility's tachyonModeEnabled; protobuf omits it when false.
    tachyon: r.status.analogProfile ? (fields.find((f) => f.field === 5)?.value ?? 0) === 1 : null,
  };
}

export function brightnessRaw(percent: number): number {
  return Math.round((Math.min(100, Math.max(0, percent)) / 100) * 255);
}

/** Effect layers to write for a chosen effect, using Wootility's defaults. */
export function rgbLayersFor(effect: string): WootingRgbEffect[] {
  if (effect === "static") return [{ ...wootingRgbEffectDefaults("analogBomb"), baseBrightness: STATIC_BOMB } as WootingRgbEffect];
  return [wootingRgbEffectDefaults(effect as WootingRgbEffect["kind"])];
}
