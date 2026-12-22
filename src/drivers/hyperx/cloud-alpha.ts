// HyperX Cloud Alpha Wireless, through its dongle. The commands come from two open projects that agree with each other:
// HeadsetControl (GPL-3.0) and HyperXCloudIIWireless (MIT); this is written from what they document (docs/headsets.md).
export interface CloudAlphaState { on: true; battery: { percent: number; charging: boolean }; muted: boolean; sidetone: boolean; sidetoneVolume: number; offAfterMin: number; voicePrompts: boolean; micAttached: boolean }
export type CloudAlphaChange = Partial<Pick<CloudAlphaState, "muted" | "sidetone" | "sidetoneVolume" | "offAfterMin" | "voicePrompts">>;
/** What the headset says by itself, when a button on it is pressed. */
export type CloudAlphaNews = { muted: boolean } | { sidetone: boolean } | { percent: number } | { charging: boolean } | { on: boolean };

const VENDOR = 0x03f0, PRODUCTS = [0x098d, 0x1743, 0x1765], REPORT = 0x21, MARK = 0xbb;
const ASK = { link: 0x03, battery: 0x0b, charging: 0x0c, muted: 0x0a, sidetone: 0x05, sidetoneVolume: 0x06, offAfterMin: 0x07, voicePrompts: 0x09, mic: 0x08 };
const SET: Record<keyof CloudAlphaChange, number> = { muted: 0x15, sidetone: 0x10, sidetoneVolume: 0x11, offAfterMin: 0x12, voicePrompts: 0x13 };
const CONNECTED = 2;
export const SIDETONE_MAX = 128;

export const isCloudAlpha = (d: HIDDevice): boolean => d.vendorId === VENDOR && PRODUCTS.includes(d.productId)
  && d.collections.some((c) => c.outputReports?.some((r) => r.reportId === REPORT) && c.inputReports?.some((r) => r.reportId === REPORT));

export class CloudAlpha {
  private queue: Promise<unknown> = Promise.resolve();
  private readonly timeoutMs: number;
  constructor(private readonly device: HIDDevice, { timeoutMs = 1200 } = {}) { this.timeoutMs = timeoutMs; }

  /** Sends one question or setting and waits for its answer. One at a time, so answers can't be mixed up. */
  private ask(command: number, value = 0): Promise<number> {
    const run = this.queue.then(() => new Promise<number>((resolve, reject) => {
      const done = (v: number | null) => { clearTimeout(timer); this.device.removeEventListener("inputreport", hear as EventListener); if (v === null) reject(new Error("The headset's dongle did not answer. Unplug it, plug it in again and retry.")); else resolve(v); };
      const hear = (e: HIDInputReportEvent) => { if (e.reportId === REPORT && e.data.byteLength >= 3 && e.data.getUint8(0) === MARK && e.data.getUint8(1) === command) done(e.data.getUint8(2)); };
      const timer = setTimeout(() => done(null), this.timeoutMs), packet = new Uint8Array(30);
      packet.set([MARK, command, value]);
      this.device.addEventListener("inputreport", hear as EventListener);
      this.device.sendReport(REPORT, packet).catch(() => done(null));
    }));
    this.queue = run.catch(() => undefined);
    return run;
  }
  private async open() { if (!this.device.opened) await this.device.open(); }

  async read(): Promise<CloudAlphaState | { on: false }> {
    await this.open();
    if ((await this.ask(ASK.link)) !== CONNECTED) return { on: false };
    const percent = await this.ask(ASK.battery), charging = (await this.ask(ASK.charging)) === 1;
    return { on: true, battery: { percent: Math.min(100, percent), charging }, muted: (await this.ask(ASK.muted)) === 1, sidetone: (await this.ask(ASK.sidetone)) === 1, sidetoneVolume: await this.ask(ASK.sidetoneVolume),
      offAfterMin: await this.ask(ASK.offAfterMin), voicePrompts: (await this.ask(ASK.voicePrompts)) === 1, micAttached: (await this.ask(ASK.mic)) === 1 };
  }
  async readBattery(): Promise<{ percent: number; charging: boolean } | null> {
    await this.open();
    return (await this.ask(ASK.link)) === CONNECTED ? { percent: Math.min(100, await this.ask(ASK.battery)), charging: (await this.ask(ASK.charging)) === 1 } : null;
  }

  /** Changes one or more settings, then reads the headset again: what it didn't keep is an error. */
  async set(change: CloudAlphaChange): Promise<CloudAlphaState | { on: false }> {
    const all = Object.entries(change) as [keyof CloudAlphaChange, boolean | number][];
    for (const [name, v] of all) if (typeof v === "number" && !(Number.isInteger(v) && v >= 0 && v <= (name === "sidetoneVolume" ? SIDETONE_MAX : 255))) throw new Error("The headset has no such value.");
    await this.open();
    for (const [name, v] of all) await this.ask(SET[name], Number(v));
    const now = await this.read();
    if (now.on) for (const [name, v] of all) if (now[name] !== v) throw new Error("The headset kept its old setting instead of the new one.");
    return now;
  }

  /** Calls `news` when the headset reports something by itself. Returns what ends it. */
  async listen(news: (n: CloudAlphaNews) => void): Promise<() => void> {
    await this.open();
    const hear = (e: HIDInputReportEvent) => {
      if (e.reportId !== REPORT || e.data.byteLength < 3 || e.data.getUint8(0) !== MARK) return;
      const v = e.data.getUint8(2);
      switch (e.data.getUint8(1)) { case 34: return news({ sidetone: v === 1 }); case 35: return news({ muted: v === 1 }); case 36: return news({ on: v === CONNECTED }); case 37: return news({ percent: Math.min(100, v) }); case 38: return news({ charging: v === 1 }); }
    };
    this.device.addEventListener("inputreport", hear as EventListener);
    return () => this.device.removeEventListener("inputreport", hear as EventListener);
  }
}
