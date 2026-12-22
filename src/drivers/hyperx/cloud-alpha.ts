// HyperX Cloud Alpha Wireless, through its dongle. What it says and how it behaves comes from open projects that tried it
// on real ones; docs/headsets.md has the evidence. This is written from what they document, no code was copied.
export interface CloudAlphaState { on: true; battery: { percent: number; charging: boolean }; muted: boolean | null; sidetone: boolean | null; offAfterMin: number | null; voicePrompts: boolean | null; micAttached: boolean | null }
export interface CloudAlphaChange { muted?: boolean; sidetone?: boolean; offAfterMin?: number; voicePrompts?: boolean }
/** What the headset says by itself, when a button on it is pressed. */
export type CloudAlphaNews = { muted: boolean } | { sidetone: boolean } | { percent: number } | { charging: boolean } | { on: boolean };

const VENDOR = 0x03f0, PRODUCTS = [0x098d, 0x1743, 0x1765], REPORT = 0x21, MARK = 0xbb;
const ASK = { link: 0x03, battery: 0x0b, charging: 0x0c, muted: 0x0a, sidetone: 0x05, offAfterMin: 0x07, voicePrompts: 0x09, mic: 0x08 };
const SET: Record<keyof CloudAlphaChange, number> = { muted: 0x15, sidetone: 0x10, offAfterMin: 0x12, voicePrompts: 0x13 };
/** Some answers come under the number of what the headset reports by itself, instead of the number that was asked. */
const ALSO: Record<number, number> = { 0x03: 0x24, 0x05: 0x22, 0x0a: 0x23, 0x0b: 0x25, 0x0c: 0x26, 0x10: 0x22, 0x15: 0x23 };
const CONNECTED = 2;
const NO_ANSWER = "The headset's dongle did not answer. Unplug it, plug it in again and retry.";

export const isCloudAlpha = (d: HIDDevice): boolean => d.vendorId === VENDOR && PRODUCTS.includes(d.productId)
  && d.collections.some((c) => c.outputReports?.some((r) => r.reportId === REPORT) && c.inputReports?.some((r) => r.reportId === REPORT));

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const hex = (n: number) => n.toString(16).padStart(2, "0");

export class CloudAlpha {
  private queue: Promise<unknown> = Promise.resolve();
  private readonly timeoutMs: number; private readonly patienceMs: number; private readonly pauseMs: number;
  private readonly said: string[] = [];
  /** `patienceMs`: how long a change may take to show. */
  constructor(private readonly device: HIDDevice, { timeoutMs = 1200, patienceMs = 8000, pauseMs = 250 } = {}) { this.timeoutMs = timeoutMs; this.patienceMs = patienceMs; this.pauseMs = pauseMs; }

  private note(way: ">" | "<", command: number, value: number) {
    const s = this.said; s.push(`${way} ${hex(command)} ${hex(value)}`);
    if (s.length > 3 && s.at(-1) === s.at(-3) && s.at(-2) === s.at(-4)) s.length -= 2; // the same question and answer again, while a change is awaited
    if (s.length > 40) s.shift();
  }
  /** The last things said to the headset and by it, for the diagnostics. */
  trace(): string { return this.said.join(", "); }

  /** Sends one question or setting and waits for its answer; null when none came. One at a time, so answers can't be mixed up. */
  private say(command: number, value = 0, ms = this.timeoutMs): Promise<number | null> {
    const run = this.queue.then(() => new Promise<number | null>((resolve) => {
      const done = (v: number | null) => { clearTimeout(timer); this.device.removeEventListener("inputreport", hear as EventListener); resolve(v); };
      const hear = (e: HIDInputReportEvent) => {
        if (e.reportId !== REPORT || e.data.byteLength < 3 || e.data.getUint8(0) !== MARK) return;
        const about = e.data.getUint8(1), v = e.data.getUint8(2); this.note("<", about, v);
        if (about === command || about === ALSO[command]) done(v);
      };
      const timer = setTimeout(() => done(null), ms), packet = new Uint8Array(30);
      packet.set([MARK, command, value]); this.note(">", command, value);
      this.device.addEventListener("inputreport", hear as EventListener);
      this.device.sendReport(REPORT, packet).catch(() => done(null));
    }));
    this.queue = run.catch(() => undefined);
    return run;
  }
  private async ask(command: number): Promise<number> { const v = await this.say(command); if (v === null) throw new Error(NO_ANSWER); return v; }
  /** A question the headset may leave open: the rest is still worth showing. */
  private async flag(command: number): Promise<boolean | null> { const v = await this.say(command); return v === null ? null : v === 1; }
  private async open() { if (!this.device.opened) await this.device.open(); }

  async read(): Promise<CloudAlphaState | { on: false }> {
    await this.open();
    if ((await this.ask(ASK.link)) !== CONNECTED) return { on: false };
    const percent = await this.ask(ASK.battery), charging = (await this.ask(ASK.charging)) === 1;
    return { on: true, battery: { percent: Math.min(100, percent), charging }, muted: await this.flag(ASK.muted), sidetone: await this.flag(ASK.sidetone),
      offAfterMin: await this.say(ASK.offAfterMin), voicePrompts: await this.flag(ASK.voicePrompts), micAttached: await this.flag(ASK.mic) };
  }
  async readBattery(): Promise<{ percent: number; charging: boolean } | null> {
    await this.open();
    return (await this.ask(ASK.link)) === CONNECTED ? { percent: Math.min(100, await this.ask(ASK.battery)), charging: (await this.ask(ASK.charging)) === 1 } : null;
  }

  /**
   * Changes one or more settings, then reads the headset again: what it didn't keep is an error.
   * It may confirm a change late, under another number or never, so its own answer to "how is it now?" decides.
   */
  async set(change: CloudAlphaChange): Promise<CloudAlphaState | { on: false }> {
    const all = Object.entries(change) as [keyof CloudAlphaChange, boolean | number][];
    for (const [name, v] of all) if (!(name in SET) || (typeof v === "number" && !(Number.isInteger(v) && v >= 0 && v <= 255))) throw new Error("The headset has no such value.");
    await this.open();
    for (const [name, v] of all) {
      await this.say(SET[name], Number(v), Math.min(this.timeoutMs, 400));
      let now: number | null = null, heard = false;
      for (const end = Date.now() + this.patienceMs; ; await wait(this.pauseMs)) {
        now = await this.say(ASK[name]); heard ||= now !== null;
        if (now === Number(v) || Date.now() >= end) break;
      }
      if (now !== Number(v)) throw new Error(!heard ? NO_ANSWER : (await this.say(ASK.link)) === CONNECTED ? "The headset kept its old setting instead of the new one." : "The headset is switched off or out of reach, so nothing was changed.");
    }
    return this.read();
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
