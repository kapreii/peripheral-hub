/** A simulated Cloud Alpha Wireless dongle, after HeadsetControl and HyperXCloudIIWireless. */
export class FakeCloudAlpha {
  vendorId = 0x03f0; productId = 0x098d; productName = "HyperX Cloud Alpha Wireless"; opened = false; silent = false; stubborn = false;
  /** As real ones were seen to do: changes that nobody confirms, that work only after a while, and answers under the number of the headset's own report. */
  echoes = true; slowMs = 0; twins = false; deaf: number[] = [];
  collections = [{ usagePage: 0xff13, usage: 1, inputReports: [{ reportId: 0x21 }], outputReports: [{ reportId: 0x21 }], featureReports: [], children: [] }];
  state: Record<string, number> = { link: 2, battery: 87, charging: 0, muted: 0, sidetone: 0, sidetoneVolume: 64, offAfter: 10, voice: 1, mic: 1 };
  sent: { id: number; data: Uint8Array }[] = [];
  private on = new Set<(e: unknown) => void>();
  async open() { this.opened = true; } async close() { this.opened = false; }
  addEventListener(_t: string, f: (e: unknown) => void) { this.on.add(f); } removeEventListener(_t: string, f: (e: unknown) => void) { this.on.delete(f); }
  say(code: number, value: number) { const b = new Uint8Array(31); b.set([0xbb, code, value]); for (const f of [...this.on]) f({ device: this, reportId: 0x21, data: new DataView(b.buffer) }); }
  async sendReport(id: number, data: BufferSource) {
    const d = new Uint8Array(data as ArrayBuffer); this.sent.push({ id, data: d.slice() });
    if (this.silent || id !== 0x21 || d[0] !== 0xbb || this.deaf.includes(d[1])) return;
    const get: Record<number, string> = { 3: "link", 11: "battery", 12: "charging", 10: "muted", 5: "sidetone", 6: "sidetoneVolume", 7: "offAfter", 9: "voice", 8: "mic" }, set: Record<number, string> = { 0x15: "muted", 0x10: "sidetone", 0x11: "sidetoneVolume", 0x12: "offAfter", 0x13: "voice" };
    if (set[d[1]] && !this.stubborn) { if (this.slowMs) setTimeout(() => { this.state[set[d[1]]] = d[2]; }, this.slowMs); else this.state[set[d[1]]] = d[2]; }
    const twin: Record<number, number> = { 3: 0x24, 5: 0x22, 10: 0x23, 11: 0x25, 12: 0x26, 0x10: 0x22, 0x15: 0x23 };
    const name = get[d[1]] ?? (this.echoes ? set[d[1]] : undefined); if (name) setTimeout(() => this.say(this.twins ? twin[d[1]] ?? d[1] : d[1], this.state[name]), 1);
  }
  asHid(): HIDDevice { return this as unknown as HIDDevice; }
}
