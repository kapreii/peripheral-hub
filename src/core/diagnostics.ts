// A small rolling log of what the hub sent to and got back from the devices, so a problem on a real
// keyboard can be copied out and looked at byte for byte.

export interface DiagEntry { at: number; kind: string; text: string }

const SHOWN_BYTES = 160;

export function hexReport(bytes: Uint8Array): string {
  const shown = bytes.subarray(0, SHOWN_BYTES);
  const h = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  const head = h(shown.subarray(0, 6)), rest = h(shown.subarray(6));
  return (rest ? `${head} ${rest}` : head) + (bytes.length > SHOWN_BYTES ? `…(${bytes.length} bytes)` : "");
}

export class DiagLog {
  entries: DiagEntry[] = [];
  constructor(readonly limit = 1000, readonly now: () => number = () => Date.now()) {}

  private muted = 0;
  /** Leaves out what a routine check sends and gets, so it doesn't push the useful lines out of the log. */
  async quietly<T>(run: () => Promise<T>): Promise<T> {
    this.muted++;
    try { return await run(); } finally { this.muted--; }
  }

  add(kind: string, text: string) {
    if (this.muted && kind === "hid") return;
    this.entries.push({ at: this.now(), kind, text });
    if (this.entries.length > this.limit) this.entries.splice(0, this.entries.length - this.limit);
  }

  toText(header: string[]): string {
    const start = this.entries[0]?.at ?? 0;
    return [...header, "", ...this.entries.map((e) => `+${e.at - start}ms ${e.kind} ${e.text}`)].join("\n");
  }
}

const bytesOf = (data: BufferSource | DataView): Uint8Array =>
  ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data);
/** Wooting config replies start with the magic d0/d1 da; everything else on the channel is key reports. */
const isWootingFrame = (b: Uint8Array) => b.length >= 3 && (b[0] === 0xd0 || b[0] === 0xd1) && b[1] === 0xda;

/** get_serial: its reply names one physical keyboard, and this log is meant to be shared. */
const SERIAL = 0x03;
const describe = (b: Uint8Array) =>
  isWootingFrame(b) && b[2] === SERIAL && b.length > 6 ? `${hexReport(b.subarray(0, 6))} (serial number hidden)` : hexReport(b);

/** Records config reports in `log` without changing them. Key presses are never recorded; `isConfig` marks other settings reports. */
export function instrumentHid(device: HIDDevice, log: DiagLog, isConfig: (reportId: number) => boolean = () => false) {
  const tagged = device as HIDDevice & { __hubDiag?: boolean };
  if (tagged.__hubDiag) return;
  tagged.__hubDiag = true;
  const feature = device.sendFeatureReport.bind(device);
  const output = device.sendReport.bind(device);
  const receive = device.receiveFeatureReport.bind(device);
  device.sendFeatureReport = (id, data) => { log.add("hid", `feature#${id} ${hexReport(bytesOf(data))}`); return feature(id, data); };
  device.sendReport = (id, data) => { log.add("hid", `output#${id} ${hexReport(bytesOf(data))}`); return output(id, data); };
  device.receiveFeatureReport = async (id) => {
    const view = await receive(id);
    const b = bytesOf(view);
    if (isWootingFrame(b)) log.add("hid", `get#${id} ${describe(b)}`);
    return view;
  };
  device.addEventListener("inputreport", (e) => {
    const b = bytesOf((e as HIDInputReportEvent).data);
    const id = (e as HIDInputReportEvent).reportId;
    if (isWootingFrame(b) || isConfig(id)) log.add("hid", `input#${id} ${describe(b)}`);
  });
}
