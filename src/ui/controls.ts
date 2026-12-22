import { positionToDpi } from "./scale.ts";
import type { LycanSnapshot } from "../drivers/lycan/client.ts";
import { actionParts, BUTTON_SLOTS, DEBOUNCE_LEVELS } from "../drivers/lycan/protocol.ts";
import type { LycanAction, LycanButton, LycanEdit } from "../drivers/lycan/protocol.ts";

/** Turns a changed mouse control (its data-* attributes, value and checked state) into one edit. */
export function editFromControl(
  data: Record<string, string | undefined>,
  value: string,
  checked: boolean,
  mouse: LycanSnapshot | null,
): LycanEdit | null {
  // A stepped slider reports its stop index; data-values names the real value of each stop.
  if (data.values) value = data.values.split(",")[Number(value)] ?? "";
  if (data.scale === "dpi") value = String(positionToDpi(Number(value)));
  const n = value.trim() === "" ? NaN : Number(value);
  const num = (f: (v: number) => LycanEdit) => (Number.isFinite(n) ? f(n) : null);

  switch (data.edit) {
    case "polling": return num((hz) => ({ kind: "polling", hz }));
    case "sleep": return num((seconds) => ({ kind: "sleep", seconds }));
    case "angle": return num((degrees) => ({ kind: "angle", degrees }));
    case "sensorPos": return num((v) => ({ kind: "sensorPos", value: v }));
    case "lod": return num((mm) => ({ kind: "lod", mm }));
    case "spdtLeft": return { kind: "spdt", left: checked, right: mouse?.spdt.right ?? false };
    case "spdtRight": return { kind: "spdt", left: mouse?.spdt.left ?? false, right: checked };
    case "longRange": return { kind: "longRange", on: checked };
    case "dpi": return num((x) => ({ kind: "dpiStage", stage: Number(data.stage), x, y: data.split ? mouse?.stages[Number(data.stage)]?.y ?? x : x }));
    case "dpiY": return num((y) => ({ kind: "dpiStage", stage: Number(data.stage), x: mouse?.stages[Number(data.stage)]?.x ?? y, y }));
    case "debouncePress": return num((press) => ({ kind: "debounce", press, release: mouse?.debounce.release ?? 10 }));
    case "debounceRelease": return num((release) => ({ kind: "debounce", press: mouse?.debounce.press ?? 5, release }));
    case "wheelDebounce": return num((ms) => ({ kind: "wheelDebounce", ms }));
    case "clickDebounce": return num((level) => { const [press, release] = DEBOUNCE_LEVELS[level - 1]; return { kind: "debounce", press, release }; });
    case "motionSync": case "angleSnap": case "competitive": return { kind: data.edit, on: checked };
    case "fireInterval": case "fireCount": {
      const button = data.button as LycanButton, now = mouse?.bindings[BUTTON_SLOTS.indexOf(button)] ?? "";
      const [, interval = 10, count = 3] = actionParts(now) ?? [];
      return num((v) => ({ kind: "button", button, action: data.edit === "fireInterval" ? `fire:${v}:${count}` : `fire:${interval}:${v}` } as LycanEdit));
    }
    case "activeStage": return num((stage) => ({ kind: "activeStage", stage }));
    case "button": return { kind: "button", button: data.button as LycanButton, action: value as LycanAction };
    default: return null;
  }
}
