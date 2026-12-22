import { describe, expect, test } from "vitest";
import { DiagLog, instrumentHid } from "../src/core/diagnostics.ts";

describe("diagnostics log", () => {
  test("keeps only the newest entries", () => {
    const log = new DiagLog(3, () => 0);
    for (let i = 0; i < 5; i++) log.add("note", `n${i}`);
    expect(log.entries.map((e) => e.text)).toEqual(["n2", "n3", "n4"]);
  });
  test("text export starts with the header and lists entries with times", () => {
    let t = 1000;
    const log = new DiagLog(10, () => t);
    log.add("error", "boom"); t = 1250;
    log.add("note", "ok");
    const text = log.toText(["Peripheral Hub 0.5.0", "Firmware 2.14.2"]);
    expect(text.split("\n").slice(0, 2)).toEqual(["Peripheral Hub 0.5.0", "Firmware 2.14.2"]);
    expect(text).toContain("+0ms error boom");
    expect(text).toContain("+250ms note ok");
  });
});

describe("HID instrumentation", () => {
  function fakeDevice() {
    const listeners: ((e: { reportId: number; data: DataView }) => void)[] = [];
    return {
      sent: [] as number[][],
      async sendFeatureReport(_id: number, data: BufferSource) { this.sent.push([...new Uint8Array(data as ArrayBuffer)]); },
      async sendReport(_id: number, data: BufferSource) { this.sent.push([...new Uint8Array(data as ArrayBuffer)]); },
      async receiveFeatureReport(_id: number) { return new DataView(new Uint8Array([0xd1, 0xda, 0x01, 0x88]).buffer); },
      addEventListener(_t: string, fn: (e: { reportId: number; data: DataView }) => void) { listeners.push(fn); },
      emit(bytes: number[]) { for (const fn of listeners) fn({ reportId: 3, data: new DataView(Uint8Array.from(bytes).buffer) }); },
    };
  }
  test("records feature and output reports in hex, and still sends them", async () => {
    const log = new DiagLog(10, () => 0);
    const dev = fakeDevice();
    instrumentHid(dev as never, log);
    await dev.sendFeatureReport(1, Uint8Array.from([0xd1, 0xda, 0x34]));
    await dev.sendReport(2, Uint8Array.from([0xd1, 0xda, 0x18, 0x04]));
    expect(dev.sent).toEqual([[0xd1, 0xda, 0x34], [0xd1, 0xda, 0x18, 0x04]]);
    expect(log.entries.map((e) => e.text)).toEqual(["feature#1 d1da34", "output#2 d1da1804"]);
  });
  test("records Wooting replies but not ordinary key reports", async () => {
    const log = new DiagLog(10, () => 0);
    const dev = fakeDevice();
    instrumentHid(dev as never, log);
    dev.emit([0xd1, 0xda, 0x34, 0x88, 0x02, 0x00, 0x18, 0x00]);
    dev.emit([0x00, 0x00, 0x04, 0x00]);
    expect(log.entries.map((e) => e.text)).toEqual(["input#3 d1da34880200 1800"]);
  });
  test("never records the keyboard's serial number", async () => {
    const log = new DiagLog(10, () => 0);
    const dev = fakeDevice();
    instrumentHid(dev as never, log);
    dev.emit([0xd1, 0xda, 0x03, 0x88, 4, 0, ...new TextEncoder().encode("A03B")]);
    expect(log.entries[0].text).toBe("input#3 d1da03880400 (serial number hidden)");
  });
  test("records the mouse's settings traffic on report 8", async () => {
    const log = new DiagLog(10, () => 0);
    const dev = fakeDevice();
    instrumentHid(dev as never, log, (id) => id === 3);
    dev.emit([0x04, 0, 0, 0, 0, 87]);
    expect(log.entries).toHaveLength(1);
  });
  test("cuts long reports so the log stays readable", async () => {
    const log = new DiagLog(10, () => 0);
    const dev = fakeDevice();
    instrumentHid(dev as never, log);
    dev.emit([0xd1, 0xda, 0x30, 0x88, 0xff, 0x00, ...Array(300).fill(0xff)]);
    expect(log.entries[0].text.length).toBeLessThan(400);
    expect(log.entries[0].text).toMatch(/…\(306 bytes\)$/);
  });
});

test("a routine check leaves no lines, everything else still does", async () => {
  const log = new DiagLog();
  await log.quietly(async () => { log.add("hid", "poll"); log.add("error", "real"); });
  log.add("hid", "write");
  expect(log.entries.map((e) => e.text)).toEqual(["real", "write"]);
});
