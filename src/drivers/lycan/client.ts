import {
  ADDR,
  BUTTON_SLOTS,
  CMD,
  LOD_LEVELS_MM,
  POLLING_RAW,
  REPORT_ID,
  actionFromBytes,
  dpiFromStageBytes,
  encodeEdit,
  handshakePacket,
  batteryPacket,
  decodeBattery,
  type LycanBattery,
  LYCAN_3955_MID,
  readLongRangePacket,
  readPacket,
  sensorPosFromRaw,
  shortcutFromBytes,
  type LycanAction,
  type LycanEdit,
} from "./protocol.ts";
import { validateLycanEdit } from "./validate.ts";

export interface LycanSnapshot {
  pollingHz: number | null;
  sleepSeconds: number | null;
  angle: number;
  sensorPos: number;
  spdt: { left: boolean; right: boolean };
  longRange: boolean;
  lodMm: number | null;
  stageCount: number;
  activeStage: number;
  stages: { x: number; y: number }[];
  bindings: (LycanAction | null)[];
  debounce: { press: number; release: number };
  wheelDebounce: number;
  motionSync: boolean;
  angleSnap: boolean;
  competitive: boolean;
}

interface Options { timeoutMs?: number; retries?: number }

const POLLING_HZ = Object.fromEntries(Object.entries(POLLING_RAW).map(([hz, raw]) => [raw, Number(hz)]));

/** Talks to the Lycan's report-8 interface. Every write is checked by reading the value back. */
export class LycanClient {
  private readonly timeoutMs: number;
  private readonly retries: number;
  private state: LycanSnapshot | null = null;
  private modelId: number | undefined;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly device: HIDDevice, opts: Options = {}) {
    // Web driver: 50 ms poll x 50 per send.
    this.timeoutMs = opts.timeoutMs ?? 2500;
    this.retries = opts.retries ?? 2;
  }

  async open(): Promise<void> {
    if (!this.device.opened) await this.device.open();
  }

  /** Which G-Wolves mouse this is. Only the Lycan 8K-3955 (MID 06) layout is implemented. */
  async identify(): Promise<{ modelId: number; supported: boolean }> {
    if (this.modelId === undefined) {
      const pid = this.device.productId;
      if (pid === 0x4719) this.modelId = 6;
      else if (pid === 0x4718) this.modelId = 4;
      else {
        const random = Array.from({ length: 4 }, () => Math.floor(Math.random() * 256));
        const reply = await this.transact(handshakePacket(random)); // throws while the mouse is asleep: ask again later
        this.modelId = reply[10] === 0 ? 2 : reply[10];
      }
    }
    return { modelId: this.modelId, supported: this.modelId === LYCAN_3955_MID };
  }

  /** Whether the mouse's own memory can be read this way, found out quickly. A receiver answers its handshake even without a mouse. */
  answers(patienceMs: number): Promise<boolean> {
    return this.transact(readPacket(ADDR.pollingRate, 2), patienceMs, 1).then(() => true, () => false);
  }

  /** One request/reply exchange; commands are serialised so replies cannot cross. */
  private transact(packet: Uint8Array, timeoutMs = this.timeoutMs, retries = this.retries): Promise<Uint8Array> {
    const run = this.queue.then(() => this.exchange(packet, timeoutMs, retries));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async exchange(packet: Uint8Array, timeoutMs: number, retries: number): Promise<Uint8Array> {
    for (let attempt = 0; attempt <= retries; attempt++) {
      const reply = await new Promise<Uint8Array | null>((resolve) => {
        const finish = (r: Uint8Array | null) => {
          clearTimeout(timer);
          this.device.removeEventListener("inputreport", onReport as EventListener);
          resolve(r);
        };
        const onReport = (e: HIDInputReportEvent) => {
          const data = new Uint8Array(e.data.buffer, e.data.byteOffset, e.data.byteLength);
          if (e.reportId === REPORT_ID && data.length === 16 && data[0] === packet[0]) finish(data.slice());
        };
        const timer = setTimeout(() => finish(null), timeoutMs);
        this.device.addEventListener("inputreport", onReport as EventListener);
        this.device.sendReport(REPORT_ID, packet as Uint8Array<ArrayBuffer>).catch(() => finish(null));
      });
      if (reply) return reply;
    }
    throw new Error("The Lycan did not answer. It may be asleep or out of range: move it, then retry.");
  }

  private async read(addr: number, len: number): Promise<Uint8Array> {
    return (await this.transact(readPacket(addr, len))).subarray(5, 5 + len);
  }
  private async readByte(addr: number): Promise<number> {
    return (await this.read(addr, 2))[0];
  }

  async readBattery(): Promise<LycanBattery | null> {
    return decodeBattery(await this.transact(batteryPacket()));
  }

  async readState(): Promise<LycanSnapshot> {
    await this.identify();
    const pollingRaw = await this.readByte(ADDR.pollingRate);
    const stageCount = await this.readByte(ADDR.stageCount);
    const activeStage = await this.readByte(ADDR.activeStage);
    const keyOp = await this.readByte(ADDR.keyOperation);
    const lodRaw = await this.readByte(ADDR.lod);
    const sleepRaw = await this.readByte(ADDR.sleep);
    const angleRaw = await this.readByte(ADDR.angleTune);
    const posRaw = await this.readByte(ADDR.sensorPos);
    const longRange = (await this.transact(readLongRangePacket()))[5] === 1;
    const stages: { x: number; y: number }[] = [];
    for (let i = 0; i < Math.min(stageCount, 7); i++) stages.push(dpiFromStageBytes(await this.read(ADDR.dpi3955 + i * 6, 6)));
    const bindings: (LycanAction | null)[] = [];
    for (let i = 0; i < BUTTON_SLOTS.length; i++) {
      const b = await this.read(ADDR.keyFunction + i * 4, 4);
      bindings.push(b[0] === 5 ? await this.readShortcut(i) : actionFromBytes(b[0], (b[1] << 8) | b[2]));
    }
    const debounce = { press: await this.readByte(ADDR.debouncePress), release: await this.readByte(ADDR.debounceRelease) };
    const wheelDebounce = await this.readByte(ADDR.wheelDebounce);
    const motionSync = (await this.readByte(ADDR.motionSync)) === 1;
    const angleSnap = (await this.readByte(ADDR.angleSnap)) === 1;
    const competitive = (await this.readByte(ADDR.competitive)) === 1;
    this.state = {
      pollingHz: POLLING_HZ[pollingRaw] ?? null,
      sleepSeconds: sleepRaw >= 3 && sleepRaw <= 60 ? sleepRaw * 10 : null,
      angle: angleRaw >= 128 ? angleRaw - 256 : angleRaw,
      sensorPos: sensorPosFromRaw(posRaw),
      spdt: { left: (keyOp & 1) === 1, right: (keyOp & 2) === 2 },
      longRange,
      lodMm: LOD_LEVELS_MM[lodRaw - 1] ?? null,
      stageCount,
      activeStage,
      stages,
      bindings,
      debounce, wheelDebounce, motionSync, angleSnap, competitive,
    };
    return this.state;
  }

  /** The key presses behind a shortcut button (10 bytes a packet; 3 bytes per event). */
  private async readShortcut(slot: number): Promise<LycanAction> {
    const at = ADDR.shortcut + slot * 32;
    const bytes = [...(await this.read(at, 10))];
    const total = Math.min(32, bytes[0] * 3 + 2);
    while (bytes.length < total) bytes.push(...(await this.read(at + bytes.length, Math.min(10, total - bytes.length))));
    return shortcutFromBytes(bytes);
  }

  /** Validates, writes, re-reads, and throws if the mouse did not keep the change. */
  async apply(edit: LycanEdit): Promise<LycanSnapshot> {
    if (!this.state) throw new Error("Read the mouse before changing settings.");
    const { modelId, supported } = await this.identify();
    if (!supported) {
      throw new Error(`This G-Wolves mouse reports MID ${modelId}; the hub only writes to the Lycan 8K-3955 (MID 06), so it is not supported yet.`);
    }
    const known = this.state.bindings.every((b) => b !== null) ? (this.state.bindings as LycanAction[]) : null;
    const problem = validateLycanEdit(edit, { bindings: known, stageCount: this.state.stageCount });
    if (problem) throw new Error(problem);

    for (const packet of encodeEdit(edit)) {
      const reply = await this.transact(packet);
      if (packet[0] === CMD.setLongRange && reply[0] !== CMD.setLongRange) throw new Error("Long distance mode was not accepted.");
    }
    const after = await this.readState();
    const kept = keptEdit(edit, after);
    if (!kept) throw new Error(`The Lycan kept its old ${edit.kind} setting instead of the new one.`);
    return after;
  }
}

function keptEdit(edit: LycanEdit, s: LycanSnapshot): boolean {
  switch (edit.kind) {
    case "polling": return s.pollingHz === edit.hz;
    case "sleep": return s.sleepSeconds === edit.seconds;
    case "angle": return s.angle === edit.degrees;
    case "sensorPos": return s.sensorPos === edit.value;
    case "spdt": return s.spdt.left === edit.left && s.spdt.right === edit.right;
    case "longRange": return s.longRange === edit.on;
    case "lod": return s.lodMm === edit.mm;
    case "dpiStage": {
      const st = s.stages[edit.stage];
      // A stage beyond the active count is not read back; trust the write ack.
      return edit.stage >= s.stageCount || (st?.x === edit.x && st?.y === edit.y);
    }
    case "activeStage": return s.activeStage === edit.stage;
    case "stageCount": return s.stageCount === edit.count;
    case "debounce": return s.debounce.press === edit.press && s.debounce.release === edit.release;
    case "wheelDebounce": return s.wheelDebounce === edit.ms;
    case "motionSync": return s.motionSync === edit.on;
    case "angleSnap": return s.angleSnap === edit.on;
    case "competitive": return s.competitive === edit.on;
    case "button": return s.bindings[BUTTON_SLOTS.indexOf(edit.button)] === edit.action;
  }
}
