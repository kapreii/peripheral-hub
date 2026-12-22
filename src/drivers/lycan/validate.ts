import { actionParts, BUTTON_SLOTS, LOD_LEVELS_MM, POLLING_RAW, type LycanAction, type LycanEdit } from "./protocol.ts";

export interface LycanState {
  /** Current action of each button slot (left, right, middle, back, forward), or null if not read. */
  bindings: LycanAction[] | null;
  stageCount: number;
}

// From mouse.xyz env-models.json, Lycan MID 06: DPIMax 40000, DPIMaxStageNum 7.
export const DPI_MIN = 1;
export const DPI_MAX = 40000;
export const MAX_STAGES = 7;

// ButtonDebounceTimeMax 30, highest release time in ButtonDebounceLevel 40, WheelDebounceTimeMax 245.
export const DEBOUNCE_PRESS_MAX = 30;
export const DEBOUNCE_RELEASE_MAX = 40;
export const WHEEL_DEBOUNCE_MAX = 245;
export const FIRE_INTERVAL_MIN = 10;
const SIMPLE_ACTIONS = new Set(["left", "right", "middle", "back", "forward", "disabled", "dpiCycle", "dpiUp", "dpiDown", "scrollUp", "scrollDown", "pollingCycle"]);

function actionProblem(action: string): string | null {
  if (SIMPLE_ACTIONS.has(action)) return null;
  const p = actionParts(action);
  if (p?.[0] === "fire" && p.length === 3) {
    return p[1] >= FIRE_INTERVAL_MIN && p[1] <= 255 && p[2] >= 1 && p[2] <= 255 ? null : `Rapid fire needs 1-255 clicks, ${FIRE_INTERVAL_MIN}-255 ms apart.`;
  }
  if (p?.[0] === "media" && p.length === 2) return p[1] > 0 && p[1] <= 0xffff ? null : "That media key is not valid.";
  if (p?.[0] === "key" && p.length === 3) return p[1] <= 15 && p[2] <= 0xe7 && (p[1] > 0 || p[2] > 0) ? null : "Choose a key for the shortcut.";
  return "The hub can't write that button action.";
}

const whole = (n: number) => Number.isInteger(n);

export function validateLycanEdit(edit: LycanEdit, state: LycanState): string | null {
  switch (edit.kind) {
    case "polling":
      return edit.hz in POLLING_RAW ? null : `${edit.hz} Hz is not a supported polling rate.`;
    case "sleep":
      if (!whole(edit.seconds) || edit.seconds < 30 || edit.seconds > 600) return "Sleep time must be 30-600 seconds.";
      return edit.seconds % 10 === 0 ? null : "The mouse stores sleep time in 10-second steps.";
    case "angle":
      if (!whole(edit.degrees)) return "Sensor angle moves in whole degrees.";
      return edit.degrees >= -30 && edit.degrees <= 30 ? null : "Sensor angle must be -30 to 30 degrees.";
    case "sensorPos":
      return whole(edit.value) && edit.value >= -100 && edit.value <= 101
        ? null
        : "Sensor center position must be a whole number from -100 to 101.";
    case "stageCount":
      return whole(edit.count) && edit.count >= 1 && edit.count <= MAX_STAGES ? null : `The mouse holds 1 to ${MAX_STAGES} DPI stages.`;
    case "debounce":
      if (!whole(edit.press) || edit.press < 0 || edit.press > DEBOUNCE_PRESS_MAX) return `Press debounce must be 0 to ${DEBOUNCE_PRESS_MAX} ms.`;
      return whole(edit.release) && edit.release >= 0 && edit.release <= DEBOUNCE_RELEASE_MAX ? null : `Release debounce must be 0 to ${DEBOUNCE_RELEASE_MAX} ms.`;
    case "wheelDebounce":
      return whole(edit.ms) && edit.ms >= 0 && edit.ms <= WHEEL_DEBOUNCE_MAX ? null : `Wheel debounce must be 0 to ${WHEEL_DEBOUNCE_MAX} ms.`;
    case "motionSync":
    case "angleSnap":
    case "competitive":
    case "spdt":
    case "longRange":
      return null;
    case "lod":
      return (LOD_LEVELS_MM as readonly number[]).includes(edit.mm)
        ? null
        : `Lift-off must be one of ${LOD_LEVELS_MM.join(", ")} mm.`;
    case "dpiStage":
      if (!whole(edit.stage) || edit.stage < 0 || edit.stage >= MAX_STAGES) return `DPI stage must be 1-${MAX_STAGES}.`;
      for (const v of [edit.x, edit.y]) {
        if (!whole(v) || v < DPI_MIN || v > DPI_MAX) return `DPI must be a whole number from ${DPI_MIN} to ${DPI_MAX}.`;
      }
      return null;
    case "activeStage":
      return whole(edit.stage) && edit.stage >= 0 && edit.stage < state.stageCount
        ? null
        : `Active DPI stage must be 1-${state.stageCount}.`;
    case "button": {
      if (!state.bindings) return "Button bindings have not been read from the mouse yet; refusing to change them.";
      const wrong = actionProblem(edit.action);
      if (wrong) return wrong;
      const after = [...state.bindings];
      after[BUTTON_SLOTS.indexOf(edit.button)] = edit.action;
      return after.includes("left")
        ? null
        : "At least one button must stay bound to Left Click, so you can never lock yourself out.";
    }
  }
}
