/**
 * A simulated Lycan receiver for tests: holds a settings memory and answers
 * report-8 packets the way the mouse does (reply echoes the command; reads
 * return memory from byte 5). It is the same behaviour G-Wolves' own web
 * driver accepted when the golden packets were captured.
 */
export class FakeLycan {
  readonly vendorId = 0x33e4;
  readonly productName: string;
  /** 0x3854 is the shared receiver, 0x4719 the Lycan 8K itself on its cable. */
  constructor(readonly productId = 0x3854) { this.productName = productId === 0x3854 ? "G-Wolves 8K Receiver" : "LYCAN"; }
  opened = false;
  collections = [] as HIDCollectionInfo[];
  memory = new Uint8Array(16384);
  longRange = 0;
  sent: Uint8Array[] = [];
  /** Addresses whose writes the fake silently drops, to simulate a mouse that refuses a value. */
  ignoreWritesTo = new Set<number>();
  /** When true the receiver never answers (mouse asleep). */
  silent = false;
  /** The receiver is there, but its mouse has gone to the cable: only the receiver's own handshake gets an answer. */
  mouseGone = false;
  /** Model id the receiver handshake reports for the mouse behind it (6 = Lycan 8K-3955). */
  modelId = 6;
  battery = { percent: 87, charging: false };
  private listeners: ((e: { reportId: number; data: DataView }) => void)[] = [];

  async sendFeatureReport() {}
  async receiveFeatureReport() { return new DataView(new ArrayBuffer(0)); }
  async open() { this.opened = true; }
  async close() { this.opened = false; }
  addEventListener(_type: "inputreport", fn: (e: { reportId: number; data: DataView }) => void) { this.listeners.push(fn); }
  removeEventListener(_type: "inputreport", fn: (e: { reportId: number; data: DataView }) => void) {
    this.listeners = this.listeners.filter((l) => l !== fn);
  }

  async sendReport(reportId: number, data: BufferSource) {
    const d = new Uint8Array(data as ArrayBuffer);
    this.sent.push(d.slice());
    if (reportId !== 8 || this.silent || (this.mouseGone && d[0] !== 0x01)) return;
    const reply = new Uint8Array(16);
    reply.set(d.subarray(0, 5));
    const addr = (d[2] << 8) | d[3];
    const len = d[4];
    if (d[0] === 0x07 && !this.ignoreWritesTo.has(addr)) for (let i = 0; i < len; i++) this.memory[addr + i] = d[5 + i];
    if (d[0] === 0x08) for (let i = 0; i < len; i++) reply[5 + i] = this.memory[addr + i];
    if (d[0] === 0x16) this.longRange = d[5];
    if (d[0] === 0x17) reply[5] = this.longRange;
    if (d[0] === 0x01) reply[10] = this.modelId;
    if (d[0] === 0x04) { reply[5] = this.battery.percent; reply[6] = this.battery.charging ? 1 : 0; }
    reply[15] = (0x55 - 8 - reply.subarray(0, 15).reduce((a, b) => a + b, 0)) & 0xff;
    setTimeout(() => this.listeners.forEach((l) => l({ reportId: 8, data: new DataView(reply.buffer) })), 1);
  }

  /** Seed a 2-byte value/complement pair the way the mouse stores it. */
  setValue(addr: number, v: number) {
    this.memory[addr] = v & 0xff;
    this.memory[addr + 1] = (0x55 - v) & 0xff;
  }

  asHid(): HIDDevice { return this as unknown as HIDDevice; }
}
