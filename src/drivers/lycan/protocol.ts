/**
 * G-Wolves Lycan 8K (PAW3955, MID 06) settings protocol: 16-byte output
 * reports on report id 8. Behaviour reproduced from G-Wolves' web driver at
 * mouse.xyz (class `Die`, 2026-12-21) and checked against packets that driver
 * produced; see test/fixtures/lycan-golden.ts and docs/lycan-protocol.md.
 *
 * Packet:  [cmd, 0, addrHi, addrLo, len, data..., checksum]
 * Checksum: report id + all 16 bytes sum to 0x55 (mod 256).
 * Write value: cmd 7, len 2, data [v, 0x55 - v].
 * Write array: cmd 7, up to 10 data bytes per packet.
 * Read: cmd 8, reply data from byte 5.
 * Long distance mode: cmd 0x16 (set), 0x17 (get).
 */
export const REPORT_ID = 8;
export const CMD = { write: 0x07, read: 0x08, setLongRange: 0x16, getLongRange: 0x17 } as const;

export const ADDR = {
  pollingRate: 0,
  stageCount: 2,
  activeStage: 4,
  keyOperation: 8, // SPDT bits: 1 left, 2 right
  lod: 10,
  keyFunction: 96, // 4 bytes per button
  debouncePress: 169,
  motionSync: 171,
  sleep: 173,
  angleSnap: 175,
  angleTune: 189,
  angleTuneState: 191,
  competitive: 225, // mouse.xyz "SensorFPS20K"
  wheelDebounce: 227,
  debounceRelease: 229,
  shortcut: 256, // 32 bytes per button
  dpi3955: 6912, // 6 bytes per stage
  sensorPosEnable: 6984,
  sensorPos: 6986,
} as const;

export type LycanButton = "left" | "right" | "middle" | "back" | "forward";
export type LycanAction =
  | "left" | "right" | "middle" | "back" | "forward"
  | "disabled" | "dpiCycle" | "dpiUp" | "dpiDown" | "scrollUp" | "scrollDown" | "pollingCycle"
  /** Clicks left `count` times, `interval` ms apart. */
  | `fire:${number}:${number}`
  /** Consumer-control usage (volume, play...). */
  | `media:${number}`
  /** Modifier bits (1 Ctrl, 2 Shift, 4 Alt, 8 Win) and a USB keyboard usage. */
  | `key:${number}:${number}`
  /** Something set elsewhere (a macro, say): shown and kept, never written. */
  | `other:${number}:${number}`;

export type LycanEdit =
  | { kind: "polling"; hz: number }
  | { kind: "sleep"; seconds: number }
  | { kind: "angle"; degrees: number }
  | { kind: "sensorPos"; value: number }
  | { kind: "spdt"; left: boolean; right: boolean }
  | { kind: "longRange"; on: boolean }
  | { kind: "lod"; mm: number }
  | { kind: "dpiStage"; stage: number; x: number; y: number }
  | { kind: "activeStage"; stage: number }
  | { kind: "stageCount"; count: number; active: number }
  | { kind: "debounce"; press: number; release: number }
  | { kind: "wheelDebounce"; ms: number }
  | { kind: "motionSync"; on: boolean }
  | { kind: "angleSnap"; on: boolean }
  | { kind: "competitive"; on: boolean }
  | { kind: "button"; button: LycanButton; action: LycanAction };

// Button slots in the order the web driver uses (KeyBindingSeq 01-05).
export const BUTTON_SLOTS: readonly LycanButton[] = ["left", "right", "middle", "back", "forward"];

// The web driver's report-8 polling table (same values OpenMouse verified on hardware).
export const POLLING_RAW: Record<number, number> = { 125: 8, 250: 4, 500: 2, 1000: 1, 2000: 16, 4000: 32, 8000: 64 };
// MID 06 lift-off levels; raw value is the 1-based position.
export const LOD_LEVELS_MM = [0.7, 0.9, 1.2, 1.4, 1.6] as const;

const TYPE = { fire: 4, shortcut: 5 } as const;
// [type, param]: type 0 disabled, 1 mouse key, 2 DPI switch, 7 polling-rate switch, 11 wheel.
const ACTION_CODES: Record<string, [number, number]> = {
  disabled: [0, 0x0000],
  left: [1, 0x0100],
  right: [1, 0x0200],
  middle: [1, 0x0400],
  back: [1, 0x0800],
  forward: [1, 0x1000],
  dpiCycle: [2, 0x0100],
  dpiUp: [2, 0x0200],
  dpiDown: [2, 0x0300],
  pollingCycle: [7, 0],
  scrollUp: [11, 0x0100],
  scrollDown: [11, 0x0200],
};

/** 85 minus the byte sum, so a block's bytes add up to 0x55. */
function complement(bytes: readonly number[]): number {
  return (0x55 - bytes.reduce((s, b) => s + b, 0)) & 0xff;
}

function packet(head: number[]): Uint8Array {
  const p = new Uint8Array(16);
  p.set(head.map((b) => b & 0xff));
  p[15] = (0x55 - REPORT_ID - p.subarray(0, 15).reduce((s, b) => s + b, 0)) & 0xff;
  return p;
}

function writeValue(addr: number, value: number): Uint8Array {
  return packet([CMD.write, 0, addr >> 8, addr & 0xff, 2, value & 0xff, complement([value & 0xff])]);
}

function writeArray(addr: number, data: readonly number[]): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let i = 0; i < data.length; i += 10) {
    const chunk = data.slice(i, i + 10);
    const a = addr + i;
    out.push(packet([CMD.write, 0, a >> 8, a & 0xff, chunk.length, ...chunk]));
  }
  return out;
}

export function readPacket(addr: number, len: number): Uint8Array {
  return packet([CMD.read, 0, addr >> 8, addr & 0xff, len]);
}

/**
 * Receiver handshake: the shared 8K receiver (0x3854) answers with the model id
 * (MID) of the mouse behind it in byte 10, 0 meaning MID 2. Shape from
 * OpenMouse's hardware-verified G-Wolves driver.
 */
export function handshakePacket(random: readonly number[] = [0, 0, 0, 0]): Uint8Array {
  return packet([0x01, 0, 0, 0, 8, ...random.slice(0, 4)]);
}
export const LYCAN_3955_MID = 6;

/** Battery request (mouse.xyz getBatPerRetry): command 0x04, no data. */
export function batteryPacket(): Uint8Array {
  return packet([0x04]);
}
export interface LycanBattery { percent: number; charging: boolean }
/** Reply byte 5 = percent, byte 6 = charging flag. */
export function decodeBattery(reply: Uint8Array): LycanBattery | null {
  if (reply[0] !== 0x04 || reply[5] > 100) return null;
  return { percent: reply[5], charging: reply[6] === 1 };
}

export function readLongRangePacket(): Uint8Array {
  return packet([CMD.getLongRange]);
}

export function sensorPosRaw(value: number): number {
  return value <= 0 ? -value : 100 + value;
}
export function sensorPosFromRaw(raw: number): number {
  return raw <= 100 ? -raw : raw - 100;
}

/** 6-byte stage entry: X and Y as (dpi - 1) in 18 bits, then a checksum byte. */
export function dpiStageBytes(x: number, y: number): number[] {
  const xr = x - 1;
  const yr = y - 1;
  const bytes = [xr & 0xff, (xr >> 8) & 0xff, yr & 0xff, (yr >> 8) & 0xff, ((xr >> 16) << 2) | ((yr >> 16) << 6)];
  return [...bytes, complement(bytes)];
}
export function dpiFromStageBytes(b: ArrayLike<number>): { x: number; y: number } {
  const x = b[0] + (b[1] << 8) + (((b[4] & 0x0c) >> 2) << 16) + 1;
  const y = b[2] + (b[3] << 8) + (((b[4] & 0xc0) >> 6) << 16) + 1;
  return { x, y };
}

export function actionFromBytes(type: number, param: number): LycanAction | null {
  for (const [name, [t, p]] of Object.entries(ACTION_CODES)) if (t === type && p === param) return name as LycanAction;
  if (type === TYPE.fire) return `fire:${param >> 8}:${param & 0xff}`;
  return `other:${type}:${param}`;
}

/** "key:3:41" → ["key", 3, 41]; null when it is not a well-formed action with numbers. */
export function actionParts(action: string): [string, ...number[]] | null {
  const [name, ...rest] = action.split(":");
  const nums = rest.map(Number);
  return rest.length > 0 && rest.every((r) => /^\d+$/.test(r)) ? [name, ...nums] : null;
}

const HID = { modifier: 0, key: 1, consumer: 2 } as const;
const MODIFIER_ORDER = [1, 4, 2, 8]; // the order mouse.xyz presses them: Ctrl, Alt, Shift, Win
/** The stored key presses of a shortcut button: [events, (0x80|type, value u16)..., (0x40|type, value u16)..., check]. */
export function shortcutBytes(action: LycanAction): number[] {
  const parts = actionParts(action);
  if (!parts) throw new Error("Not a shortcut.");
  const presses: [number, number][] = parts[0] === "media"
    ? [[HID.consumer, parts[1]]]
    : [...MODIFIER_ORDER.filter((m) => parts[1] & m).map((m): [number, number] => [HID.modifier, m]), ...(parts[2] ? [[HID.key, parts[2]] as [number, number]] : [])];
  const bytes = [presses.length * 2];
  for (const [t, v] of presses) bytes.push(0x80 | t, v & 0xff, v >> 8);
  for (const [t, v] of [...presses].reverse()) bytes.push(0x40 | t, v & 0xff, v >> 8);
  return [...bytes, complement(bytes)];
}
export function shortcutFromBytes(b: ArrayLike<number>): LycanAction {
  let mods = 0, key = 0;
  for (let i = 0; i < b[0] / 2; i++) {
    const type = b[1 + i * 3] & 0x3f, value = b[2 + i * 3] | (b[3 + i * 3] << 8);
    if (type === HID.consumer) return `media:${value}`;
    if (type === HID.modifier) mods |= value; else key = value;
  }
  return `key:${mods}:${key}`;
}

export function encodeEdit(edit: LycanEdit): Uint8Array[] {
  switch (edit.kind) {
    case "polling": {
      const raw = POLLING_RAW[edit.hz];
      if (raw === undefined) throw new Error(`${edit.hz} Hz is not a Lycan polling rate.`);
      return [writeValue(ADDR.pollingRate, raw)];
    }
    case "sleep":
      return [writeValue(ADDR.sleep, edit.seconds / 10)];
    case "angle":
      return [writeValue(ADDR.angleTuneState, 1), writeValue(ADDR.angleTune, edit.degrees & 0xff)];
    case "sensorPos":
      return [writeValue(ADDR.sensorPosEnable, 1), writeValue(ADDR.sensorPos, sensorPosRaw(edit.value))];
    case "spdt":
      return [writeValue(ADDR.keyOperation, (edit.left ? 1 : 0) | (edit.right ? 2 : 0))];
    case "longRange":
      return [packet([CMD.setLongRange, 0, 0, 0, 10, edit.on ? 1 : 0])];
    case "lod": {
      const index = LOD_LEVELS_MM.indexOf(edit.mm as (typeof LOD_LEVELS_MM)[number]);
      if (index < 0) throw new Error(`${edit.mm} mm is not a Lycan lift-off level.`);
      return [writeValue(ADDR.lod, index + 1)];
    }
    case "dpiStage":
      return writeArray(ADDR.dpi3955 + edit.stage * 6, dpiStageBytes(edit.x, edit.y));
    case "activeStage":
      return [writeValue(ADDR.activeStage, edit.stage)];
    case "stageCount":
      return [writeValue(ADDR.stageCount, edit.count), writeValue(ADDR.activeStage, Math.min(edit.active, edit.count - 1))];
    case "debounce":
      return [writeValue(ADDR.debouncePress, edit.press), writeValue(ADDR.debounceRelease, edit.release)];
    case "wheelDebounce": return [writeValue(ADDR.wheelDebounce, edit.ms)];
    case "motionSync": return [writeValue(ADDR.motionSync, Number(edit.on))];
    case "angleSnap": return [writeValue(ADDR.angleSnap, Number(edit.on))];
    case "competitive": return [writeValue(ADDR.competitive, Number(edit.on))];
    case "button": {
      const slot = BUTTON_SLOTS.indexOf(edit.button);
      const parts = actionParts(edit.action);
      const before: Uint8Array[] = [];
      let code = ACTION_CODES[edit.action];
      if (parts?.[0] === "fire") code = [TYPE.fire, (parts[1] << 8) | parts[2]];
      else if (parts?.[0] === "key" || parts?.[0] === "media") {
        before.push(...writeArray(ADDR.shortcut + slot * 32, shortcutBytes(edit.action)));
        code = [TYPE.shortcut, 0];
      }
      if (!code) throw new Error("The hub can't write that button action.");
      const [type, param] = code;
      const bytes = [type, param >> 8, param & 0xff];
      return [...before, ...writeArray(ADDR.keyFunction + slot * 4, [...bytes, complement(bytes)])];
    }
  }
}

/** The six "Click Debounce" levels mouse.xyz has for this mouse, as press and release time in ms (ButtonDebounceLevel, MID 06). */
export const DEBOUNCE_LEVELS: readonly (readonly [press: number, release: number])[] = [[3, 10], [5, 10], [10, 15], [10, 20], [15, 25], [15, 40]];
