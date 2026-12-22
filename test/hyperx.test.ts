import { describe, expect, test } from "vitest";
import { CloudAlpha, isCloudAlpha } from "../src/drivers/hyperx/cloud-alpha.ts";
import { FakeCloudAlpha } from "./fixtures/fake-cloud-alpha.ts";

const client = (h: FakeCloudAlpha) => new CloudAlpha(h.asHid(), { timeoutMs: 30 });
describe("HyperX Cloud Alpha Wireless", () => {
  test("is recognised by its dongle, on the interface that takes report 33", () => {
    const h = new FakeCloudAlpha(); expect(isCloudAlpha(h.asHid())).toBe(true);
    expect(isCloudAlpha({ ...h.asHid(), productId: 0x0d93 } as HIDDevice)).toBe(false);
    expect(isCloudAlpha({ vendorId: 0x03f0, productId: 0x098d, collections: [{ outputReports: [], inputReports: [] }] } as unknown as HIDDevice)).toBe(false);
  });
  test("asks the way the headset expects: report 33, 0xBB, the question, padded", async () => {
    const h = new FakeCloudAlpha(); await client(h).read();
    expect(h.sent.every((p) => p.id === 0x21 && p.data[0] === 0xbb)).toBe(true); expect(h.sent.map((p) => p.data[1])).toEqual([0x03, 0x0b, 0x0c, 0x0a, 0x05, 0x06, 0x07, 0x09, 0x08]);
  });
  test("reads everything it can tell", async () => {
    const h = new FakeCloudAlpha(); Object.assign(h.state, { battery: 73, charging: 0, muted: 0, sidetone: 1, sidetoneVolume: 40, offAfter: 20, voice: 1, mic: 1 });
    expect(await client(h).read()).toEqual({ on: true, battery: { percent: 73, charging: false }, muted: false, sidetone: true, sidetoneVolume: 40, offAfterMin: 20, voicePrompts: true, micAttached: true });
  });
  test("switched off: says so and asks nothing further", async () => {
    const h = new FakeCloudAlpha(); h.state.link = 1; expect(await client(h).read()).toEqual({ on: false }); expect(h.sent).toHaveLength(1);
  });
  test.each([["muted", true, 0x15, "muted", 1], ["sidetone", false, 0x10, "sidetone", 0], ["sidetoneVolume", 90, 0x11, "sidetoneVolume", 90], ["offAfterMin", 30, 0x12, "offAfter", 30], ["voicePrompts", false, 0x13, "voice", 0]] as const)("sets %s and reads it back", async (name, value, command, stored, raw) => {
    const h = new FakeCloudAlpha(); Object.assign(h.state, { sidetone: 1, voice: 1 }); const s = await client(h).set({ [name]: value });
    expect(h.sent.some((p) => p.data[1] === command && p.data[2] === raw)).toBe(true); expect(h.state[stored]).toBe(raw); expect(s).toMatchObject({ [name]: value });
  });
  test("a value the headset doesn't keep is an error, not a success", async () => {
    const h = new FakeCloudAlpha(); h.stubborn = true; await expect(client(h).set({ offAfterMin: 30 })).rejects.toThrow(/kept/);
  });
  test("refuses values outside what the headset knows", async () => {
    const h = new FakeCloudAlpha(); for (const bad of [{ sidetoneVolume: 300 }, { offAfterMin: -1 }, { sidetoneVolume: 1.5 }, { offAfterMin: NaN }]) await expect(client(h).set(bad)).rejects.toThrow(); expect(h.sent).toHaveLength(0);
  });
  test("buttons on the headset are heard without asking", async () => {
    const h = new FakeCloudAlpha(), c = client(h), heard: unknown[] = []; await c.listen((e) => heard.push(e));
    h.say(35, 1); h.say(34, 0); h.say(37, 61); h.say(38, 1); h.say(36, 1); h.say(99, 5);
    expect(heard).toEqual([{ muted: true }, { sidetone: false }, { percent: 61 }, { charging: true }, { on: false }]);
  });
  test("no answer: a message to act on", async () => { const h = new FakeCloudAlpha(); h.silent = true; await expect(client(h).read()).rejects.toThrow(/did not answer/); });
});
