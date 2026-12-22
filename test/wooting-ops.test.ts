import { describe, expect, test } from "vitest";
import {
  decodeWootingAkcProfile, encodeWootingAkcItem, encodeWootingAkcPayload,
} from "@openmouse/keyboard-protocol/wooting";
import { FakeWooting } from "./fixtures/fake-wooting.ts";
import { importProfile, WootingOps } from "../src/drivers/wooting/ops.ts";
import { frameProfileOutput } from "../src/drivers/wooting/keymap.ts";
import { getBytes, getVarint, setBytes } from "../src/drivers/wooting/proto.ts";
import { encodeWootingRgbColors, decodeWootingRgbColors } from "@openmouse/keyboard-protocol/wooting";

const A = 0x61, D = 0x63;
const socdItem = () => encodeWootingAkcItem({ keyIndex: A, layer: 0, kind: "socd", payload: encodeWootingAkcPayload({ kind: "socd", secondaryKey: D, socdMode: 4, inputBothOnBottomOut: false }) });
const akcBody = (items: Uint8Array[]) => Uint8Array.from([...items.flatMap((i) => [0x0a, i.length, ...i]), 0x18, items.length]);

describe("advanced keys", () => {
  test("an empty profile (trailer only, as firmware 2.14 sends it) reads as no advanced keys, not as a failure", async () => {
    const board = new FakeWooting();
    board.set(0x34, 0, [0x18, 0x00]);
    // The driver's decoder calls this unreadable, which is what showed the error on screen.
    expect(decodeWootingAkcProfile(Uint8Array.from([0xd1, 0xda, 0x34, 0x88, 2, 0, 0x18, 0]))).toBeNull();
    expect((await new WootingOps(board, 0).readAkc()).combos).toEqual([]);
  });
  test("reads existing items", async () => {
    const board = new FakeWooting();
    board.set(0x34, 0, akcBody([socdItem()]));
    const read = await new WootingOps(board, 0).readAkc();
    expect(read.combos.map((c) => [c.kind, c.keyIndex, c.secondaryKeyIndex])).toEqual([["socd", A, D]]);
  });
  test("a read the board never answers is an error that says so", async () => {
    const board = new FakeWooting();
    await expect(new WootingOps(board, 0).readAkc()).rejects.toThrow(/advanced keys.*not.*read/i);
  });
  test("adds an item to an empty profile on the active profile, saves it there, and waits for the board", async () => {
    const board = new FakeWooting();
    board.active = 2; board.lag = 3;
    board.set(0x34, 2, [0x18, 0x00]);
    await new WootingOps(board, 2).editAkc(A, 0, { kind: "socd", secondaryKey: D, socdMode: 4, inputBothOnBottomOut: false });
    expect(board.outputs.every((o) => o.command === 0x18 && o.profile === 2)).toBe(true);
    expect(board.saves).toEqual([{ command: 0x35, profile: 2 }]);
    expect((await new WootingOps(board, 2).readAkc()).combos).toHaveLength(1);
  });
  test("removing the last item writes an empty profile", async () => {
    const board = new FakeWooting();
    board.set(0x34, 0, akcBody([socdItem()]));
    await new WootingOps(board, 0).editAkc(A, 0, null);
    expect((await new WootingOps(board, 0).readAkc()).combos).toEqual([]);
  });
  test("a write the board never shows is reported, not silently accepted", async () => {
    const board = new FakeWooting();
    board.set(0x34, 0, [0x18, 0x00]);
    board.ignoreWrites = true;
    await expect(new WootingOps(board, 0).editAkc(A, 0, { kind: "toggleKey", keybind: 4 })).rejects.toThrow(/did not take/i);
  });
});

describe("reads", () => {
  test("retry when the board misses a reply", async () => {
    const board = new FakeWooting();
    board.set(0x34, 0, [0x18, 0x00]);
    board.silentQueries = 2;
    expect((await new WootingOps(board, 0).readAkc()).combos).toEqual([]);
  });
});

describe("per-key actuation", () => {
  test("all selected keys go out in one write, tagged with the active profile, and wait for the board", async () => {
    const board = new FakeWooting();
    board.active = 1; board.lag = 2;
    board.set(0x31, 1, []);
    await new WootingOps(board, 1).setActuation([0x20, 0x21, 0x22], 1.5);
    expect(board.outputs).toHaveLength(1);
    expect(board.outputs[0]).toMatchObject({ command: 0x15, profile: 1, save: true });
    const after = await new WootingOps(board, 1).readActuation();
    expect(after.overrides.map((o) => [o.key, o.actuationMm])).toEqual([[0x20, 1.5], [0x21, 1.5], [0x22, 1.5]]);
  });
  test("null removes the override", async () => {
    const board = new FakeWooting();
    board.set(0x31, 0, []);
    await new WootingOps(board, 0).setActuation([0x20], 1);
    expect((await new WootingOps(board, 0).readActuation()).overrides).toHaveLength(1);
    await new WootingOps(board, 0).setActuation([0x20], null);
    expect((await new WootingOps(board, 0).readActuation()).overrides).toEqual([]);
  });
});

describe("per-key Rapid Trigger", () => {
  test("writes the keys to the active profile and confirms them", async () => {
    const board = new FakeWooting();
    board.active = 3; board.lag = 1;
    board.set(0x3d, 3, []);
    await new WootingOps(board, 3).setRapid([0x61, 0x63], { sensitivityMm: 0.3, continuous: false });
    expect(board.outputs[0]).toMatchObject({ command: 0x1d, profile: 3, save: true });
    const groups = (await new WootingOps(board, 3).readRapid()).groups;
    expect(groups.flatMap((g) => g.keys).sort()).toEqual([0x61, 0x63]);
  });
});

// Profile base (0x27 / output 0x11): outer field 1 holds KBase. Field 5 = Tachyon (Wootility KBase).
const base = (...kbase: number[]) => Uint8Array.from([0x0a, kbase.length, ...kbase, 0x10, 0x07]);

describe("profile base and Tachyon", () => {
  test("turning Tachyon on keeps unknown fields, and adds no mode to firmware that doesn't have one", async () => {
    const board = new FakeWooting();
    board.set(0x27, 0, base(0x08, 0xb3, 0x86, 0x01, 0x18, 0x01, 0x28, 0x00, 0x60, 0x09));
    await new WootingOps(board, 0).setBase({ tachyon: true });
    const body = board.get(0x27, 0)!;
    expect(getVarint(getBytes(body, 1)!, 5)).toBe(1);
    expect(getVarint(getBytes(body, 1)!, 9)).toBeNull();
    expect(getVarint(getBytes(body, 1)!, 12)).toBe(9); // unknown field survives
    expect(getVarint(body, 2)).toBe(7);
    expect(board.outputs[0]).toMatchObject({ command: 0x11, profile: 0, save: true });
  });
  test("default actuation and Rapid Trigger use the same path", async () => {
    const board = new FakeWooting();
    board.active = 1;
    board.set(0x27, 1, base(0x08, 0x80, 0xa0, 0x01, 0x18, 0x00));
    await new WootingOps(board, 1).setBase({ actuationMm: 2, rapidTriggerEnabled: true, rapidTriggerSensitivityMm: 0.5 });
    const kbase = getBytes(board.get(0x27, 1)!, 1)!;
    expect(getVarint(kbase, 1)).toBe(16384 + 2 * 4096);
    expect(getVarint(kbase, 3)).toBe(1);
    expect(getVarint(kbase, 4)).toBe(16384 + 0.5 * 4096);
  });
});

// RgbProfileCore: field 1 base { 1 brightness }, field 4 effectsV2. Field 2 here stands for a field the hub doesn't know.
const core = Uint8Array.from([0x0a, 0x03, 0x08, 0xff, 0x01, 0x12, 0x01, 0x05, 0x22, 0x00]);

const page = (c: number, rows = 3) => encodeWootingRgbColors(Array.from({ length: rows }, () => Array(21).fill(c)));
/** A board with lights on `profile`, as the 60HE stores them. */
function lit(profile = 0, brightness = 255) {
  const board = new FakeWooting();
  board.active = profile;
  board.set(0x32, profile, [0x0a, 0x03, 0x08, 0x80 | (brightness & 0x7f), brightness >> 7, 0x12, 0x01, 0x05, 0x22, 0x00]);
  board.set(0x23, profile, page(9)); board.set(0x24, profile, page(9));
  board.set(0x27, profile, base(0x08, 0xb3, 0x86, 0x01, 0x18, 0x01, 0x28, 0x00));
  board.set(0x37, profile, [0x0a, 0x01, 0x41]);
  return board;
}
const brightnessOf = (body: Uint8Array | null) => getVarint(getBytes(body!, 1)!, 1);

describe("RGB", () => {
  test("brightness patches only the brightness byte, keeps other fields, then saves to the active profile", async () => {
    const board = lit(1);
    board.lag = 2;
    await new WootingOps(board, 1).setRgbBrightness(64);
    const body = board.get(0x32, 1)!;
    expect(brightnessOf(body)).toBe(64);
    expect([...getBytes(body, 2)!]).toEqual([0x05]);
    expect(board.saves).toEqual([{ command: 0x08, profile: 1 }]);
  });
  test("goes out like Wootility's own save: lights and both color pages to the running copy, then the save command", async () => {
    const board = lit(1);
    await new WootingOps(board, 1).setRgbBrightness(64);
    expect(board.outputs.map((o) => [o.command, o.profile, o.save])).toEqual([[0x16, 0, false], [0x0e, 0, false], [0x0f, 0, false]]);
  });
  test("lights the keyboard runs but never saved don't slip into the profile with the next change", async () => {
    const board = lit(0, 255);
    board.run(0x32, [0x0a, 0x02, 0x08, 0x00, 0x22, 0x00]); // running at 0 % while the profile holds 100 %, as on the real 60HE
    await new WootingOps(board, 0).setRgbColor(0xf800);
    expect(brightnessOf(board.get(0x32, 0))).toBe(255);
  });
  test("a board that only stores lights written with the save flag still takes the change", async () => {
    const board = lit(2);
    board.ignoreRgbSave = true;
    await new WootingOps(board, 2).setRgbBrightness(64);
    expect(brightnessOf(board.get(0x32, 2))).toBe(64);
  });
  test("an effect change replaces field 4 only", async () => {
    const board = lit();
    await new WootingOps(board, 0).setRgbEffect("wave");
    const body = board.get(0x32, 0)!;
    expect(getBytes(body, 4)!.length).toBeGreaterThan(0);
    expect(brightnessOf(body)).toBe(255);
  });
  test("an effect the board packs without its zeros is still the same effect", async () => {
    const board = lit(), ops = new WootingOps(board, 0);
    // Wave: color 0, speed 16, direction 0, stored as just the speed.
    board.repack = (read, body) => read === 0x32 ? setBytes(body, 4, Uint8Array.from([0x0a, 4, 0x0a, 2, 0x10, 16])) : body;
    await ops.setRgbEffect("wave", { color: 0, speed: 16, direction: 0 });
    expect(await ops.readRgbLayer()).toMatchObject({ kind: "wave", speed: 16, direction: 0 });
  });
  test("Static is an empty effect list, the way the 60HE holds it", async () => {
    const board = lit(), ops = new WootingOps(board, 0);
    await ops.setRgbEffect("wave");
    await ops.setRgbEffect("static");
    expect([...getBytes(board.get(0x32, 0)!, 4)!]).toEqual([]);
    expect(await ops.readRgbLayer()).toBeNull();
  });
  test("an RGB write the board never shows is reported", async () => {
    const board = lit();
    board.ignoreWrites = true;
    await expect(new WootingOps(board, 0).setRgbBrightness(10)).rejects.toThrow(/did not take/i);
  });
});

describe("the keyboard runs what was saved", () => {
  const tachyonOf = (body: Uint8Array | null) => getVarint(getBytes(body!, 1)!, 5);
  test("a change is loaded into the running copy after it is saved", async () => {
    const board = lit(1), ops = new WootingOps(board, 1);
    board.lag = 2;
    expect(await ops.commit(() => ops.setBase({ tachyon: true }))).toMatchObject({ running: true });
    expect([tachyonOf(board.get(0x27, 1)), tachyonOf(board.running(0x27))]).toEqual([1, 1]);
    expect(board.reloads).toEqual([1]);
    await ops.commit(() => ops.setRgbBrightness(64));
    expect(brightnessOf(board.running(0x32))).toBe(64);
  });
  test("a keyboard that keeps running its old settings is reported", async () => {
    const board = lit(), ops = new WootingOps(board, 0);
    board.ignoreReload = true;
    expect(await ops.commit(() => ops.setBase({ tachyon: true }))).toMatchObject({ running: false });
  });
  test("a failed change leaves the keyboard running its saved profile", async () => {
    const board = lit(), ops = new WootingOps(board, 0);
    board.run(0x32, [0x0a, 0x02, 0x08, 0x00, 0x22, 0x00]);
    await expect(ops.commit(async () => { await board.output(frameProfileOutput(0x16, { save: false, profileIndex: 0 }, board.get(0x32, 0)!.map((b, i) => (i === 3 ? 0x90 : b)))); throw new Error("half-way"); })).rejects.toThrow("half-way");
    expect(brightnessOf(board.running(0x32))).toBe(0); // half-sent lights are gone, and off is still off
  });
  test("settings the keyboard runs differently are found, and only then", async () => {
    const board = lit(), ops = new WootingOps(board, 0);
    expect(await ops.runningDiffers()).toBeNull();
    board.run(0x32, [0x0a, 0x02, 0x08, 0x00, 0x22, 0x00]);
    expect(await ops.runningDiffers()).toBeNull(); // a light turned down on the keyboard is a choice, not a fault
    board.run(0x32, board.get(0x32, 0)!);
    board.run(0x27, base(0x08, 0xb3, 0x86, 0x01, 0x18, 0x01, 0x28, 0x01));
    expect(await ops.runningDiffers()).toEqual({ tachyon: true });
    board.run(0x27, base(0x08, 0xb4, 0x86, 0x01, 0x18, 0x01, 0x28, 0x00));
    expect(await ops.runningDiffers()).toEqual({ tachyon: null });
  });
  test("what the keyboard runs can be kept: it is saved into the profile, and the rest of the profile stays", async () => {
    const board = lit(0, 255), ops = new WootingOps(board, 0);
    board.run(0x32, [0x0a, 0x02, 0x08, 0x28, 0x22, 0x00]); // brightness 40
    board.run(0x27, base(0x08, 0xb3, 0x86, 0x01, 0x18, 0x01, 0x28, 0x01));
    await ops.commit(() => ops.keepRunning());
    expect([brightnessOf(board.get(0x32, 0)), tachyonOf(board.get(0x27, 0))]).toEqual([40, 1]);
    expect([...getBytes(board.get(0x32, 0)!, 2)!]).toEqual([0x05]);
    expect(await ops.runningDiffers()).toBeNull();
  });
  test("copying a profile to another slot loads the active one again", async () => {
    const board = lit(0), ops = new WootingOps(board, 0);
    for (const c of [0x32, 0x23, 0x24]) board.set(c, 2, board.get(c, 0)!);
    await ops.commit(() => ops.forProfile(2).setRgbBrightness(64));
    expect([brightnessOf(board.get(0x32, 0)), brightnessOf(board.get(0x32, 2)), brightnessOf(board.running(0x32))]).toEqual([255, 64, 255]);
    expect(board.reloads).toEqual([0]);
  });
});

describe("Wootility's save counter", () => {
  test("moves with every change, so Wootility reads the keyboard again instead of showing what it remembers", async () => {
    const board = lit(1), ops = new WootingOps(board, 1);
    await ops.commit(() => ops.setBase({ tachyon: true }));
    expect(board.counters[1]).toBe(98);
    expect([...board.get(0x37, 1)!]).toEqual([0x0a, 0x01, 0x41]); // the name itself is written back unchanged
  });
  test("is left alone when the change already moved it", async () => {
    const board = lit(0), ops = new WootingOps(board, 0);
    await ops.commit(() => ops.rename("Ranked"));
    expect(board.counters[0]).toBe(98);
  });
});

describe("the lights stay the way they are on the keyboard", () => {
  // Told by the owner of the 60HE: lights off is how the keyboard is meant to be.
  const off = [0x0a, 0x02, 0x08, 0x00, 0x22, 0x00];
  const dark = () => { const board = lit(0, 255); board.run(0x32, off); return { board, ops: new WootingOps(board, 0) }; };
  /** Brightness of everything the hub ever sent to the lights: 0 all along means they didn't even flash. */
  const sent = (board: FakeWooting) => board.outputs.filter((o) => o.command === 0x16).map((o) => brightnessOf(o.body) ?? 0);

  test.each([
    ["turning Tachyon on", (o: WootingOps) => o.setTachyon(true)], ["turning Tachyon off", (o: WootingOps) => o.setTachyon(false)],
    ["another actuation", (o: WootingOps) => o.setBase({ actuationMm: 1 })], ["another name", (o: WootingOps) => o.rename("Main")],
    ["another color", (o: WootingOps) => o.setRgbColor(0xf800)], ["an effect", (o: WootingOps) => o.setRgbEffect("wave")], ["using the saved settings", (o: WootingOps) => o.useSaved()],
  ] as const)("off stays off, without a flash: %s", async (_name, change) => {
    const { board, ops } = dark(); await ops.commit(() => change(ops));
    expect(brightnessOf(board.running(0x32)) ?? 0).toBe(0); expect(Math.max(0, ...sent(board))).toBe(0);
    expect(brightnessOf(board.get(0x32, 0)) ?? 0).toBe(0); // also after plugging it in again
  });
  test("a light turned down with the keyboard's own keys stays there too", async () => {
    const board = lit(0, 255), ops = new WootingOps(board, 0); board.run(0x32, [0x0a, 0x02, 0x08, 0x28, 0x22, 0x00]);
    await ops.commit(() => ops.setBase({ actuationMm: 1 })); expect(brightnessOf(board.running(0x32))).toBe(40);
    expect([...getBytes(board.get(0x32, 0)!, 2)!]).toEqual([0x05]); // and nothing else about the lights changes
  });
  test("only the brightness slider itself changes the brightness", async () => {
    const { board, ops } = dark(); expect(await ops.commit(() => ops.setRgbBrightness(64), { light: true })).toMatchObject({ running: true });
    expect([brightnessOf(board.running(0x32)), brightnessOf(board.get(0x32, 0))]).toEqual([64, 64]);
  });
  test("a brightness the keyboard doesn't take is still reported", async () => {
    const board = lit(0, 255), ops = new WootingOps(board, 0); board.ignoreReload = true;
    const change = ops.commit(async () => { await ops.setRgbBrightness(64); board.run(0x32, off); }, { light: true }); expect(await change).toMatchObject({ running: false });
  });
  test("where both are the same, no light is written at all", async () => { const board = lit(0, 120), ops = new WootingOps(board, 0); await ops.commit(() => ops.setBase({ actuationMm: 1 })); expect(sent(board)).toEqual([]); });
  test("Tachyon's own 70 % limit is not mistaken for a choice", async () => {
    const board = lit(0, 255), ops = new WootingOps(board, 0); board.set(0x27, 0, base(0x08, 0xb3, 0x86, 0x01, 0x18, 0x01, 0x28, 0x01)); board.run(0x32, [0x0a, 0x03, 0x08, 0xb3, 0x01, 0x22, 0x00]);
    await ops.commit(() => ops.setBase({ actuationMm: 1 })); expect(brightnessOf(board.get(0x32, 0))).toBe(255);
  });
  test("what the keyboard shows is what the hub shows", async () => { const { ops } = dark(); expect(await ops.runningLight()).toBe(0); expect(await new WootingOps(lit(0, 120), 0).runningLight()).toBe(120); });
});

describe("Tachyon and the lights, as in Wootility", () => {
  test("turning it on lowers the light to the 70 % limit", async () => {
    const board = lit(0, 255), ops = new WootingOps(board, 0);
    await ops.commit(() => ops.setTachyon(true));
    expect([brightnessOf(board.running(0x32)), brightnessOf(board.get(0x32, 0))]).toEqual([179, 179]);
    expect(getVarint(getBytes(board.running(0x27)!, 1)!, 5)).toBe(1);
  });
  test("a light already below the limit stays, and turning Tachyon off doesn't touch it", async () => {
    const board = lit(0, 100), ops = new WootingOps(board, 0);
    await ops.setTachyon(true); await ops.setTachyon(false);
    expect(brightnessOf(board.get(0x32, 0))).toBe(100);
    expect(board.outputs.filter((o) => o.command === 0x16)).toEqual([]);
  });
  test("firmware before 2.10 can't keep effects during Tachyon, so they are taken out as Wootility does", async () => {
    const board = lit(0, 100), ops = new WootingOps(board, 0);
    await ops.setRgbEffect("wave");
    await ops.setTachyon(true, true);
    expect(await ops.readRgbLayer()).toMatchObject({ kind: "wave" });
    await ops.setTachyon(true, false);
    expect(await ops.readRgbLayer()).toBeNull();
  });
  test("loading a profile that has Tachyon on, but isn't running it, keeps to the limit too", async () => {
    const board = lit(0, 255), ops = new WootingOps(board, 0);
    board.set(0x27, 0, base(0x08, 0xb3, 0x86, 0x01, 0x18, 0x01, 0x28, 0x01));
    board.run(0x27, base(0x08, 0xb3, 0x86, 0x01, 0x18, 0x01, 0x28, 0x00));
    await ops.commit(() => ops.useSaved());
    expect(brightnessOf(board.running(0x32))).toBe(179);
    expect(getVarint(getBytes(board.running(0x27)!, 1)!, 5)).toBe(1);
  });
});

describe("Tachyon is a flag and a mode", () => {
  // The profile block of the 60HE this went wrong on (firmware 2.14.2): flag on, mode off, lights off.
  const real = (flag: number, mode: number) => Uint8Array.from([10, 20, 8, 179, 134, 1, 16, 1, 24, 0, 32, 205, 137, 1, 40, flag, 48, 2, 56, 1, 72, mode]);
  const stored = (body: Uint8Array | null) => [5, 9].map((f) => getVarint(getBytes(body!, 1)!, f));
  const board60 = (flag: number, mode: number, brightness = 0) => { const board = lit(0, brightness); board.set(0x27, 0, real(flag, mode)); return board; };

  test("turning it on sets both, so the keyboard really runs it", async () => {
    const board = board60(0, 0), ops = new WootingOps(board, 0);
    expect(await ops.commit(() => ops.setTachyon(true))).toMatchObject({ running: true });
    expect([stored(board.get(0x27, 0)), stored(board.running(0x27))]).toEqual([[1, 1], [1, 1]]);
  });
  test("turning it off clears both", async () => {
    const board = board60(1, 1), ops = new WootingOps(board, 0);
    expect(await ops.commit(() => ops.setTachyon(false))).toMatchObject({ running: true });
    expect([stored(board.get(0x27, 0)), stored(board.running(0x27))]).toEqual([[0, 0], [0, 0]]);
  });
  test("a keyboard left with only the flag by an older hub works again after switching it on once", async () => {
    const board = board60(1, 0), ops = new WootingOps(board, 0);
    expect(stored(board.running(0x27))).toEqual([0, 0]);
    expect(await ops.commit(() => ops.setTachyon(true))).toMatchObject({ running: true });
    expect(stored(board.running(0x27))).toEqual([1, 1]);
  });
  test("the flag alone is not Tachyon: saved and running are the same then, and nothing is reported", async () => {
    expect(await new WootingOps(board60(1, 0), 0).runningDiffers()).toBeNull();
  });
  test("a special mode another program chose stays", async () => {
    const board = board60(1, 3), ops = new WootingOps(board, 0);
    await ops.commit(() => ops.setTachyon(true));
    expect(stored(board.get(0x27, 0))).toEqual([1, 3]);
  });
  test("keeping what runs keeps the mode with it", async () => {
    const board = board60(0, 0), ops = new WootingOps(board, 0);
    board.run(0x27, real(1, 1));
    await ops.commit(() => ops.keepRunning());
    expect(stored(board.get(0x27, 0))).toEqual([1, 1]);
  });
});

describe("RGB colour for every key", () => {
  test("fills both colour pages of the active profile, confirms them, then saves", async () => {
    const board = lit(2);
    board.lag = 1;
    board.set(0x23, 2, encodeWootingRgbColors([[0, 0, 0], [0, 0]]));
    board.set(0x24, 2, encodeWootingRgbColors([[0, 0]]));
    await new WootingOps(board, 2).setRgbColor(0xf800);
    const page = (cmd: number) => decodeWootingRgbColors(Uint8Array.from([0xd1, 0xda, cmd, 0x88, board.get(cmd, 2)!.length, 0, ...board.get(cmd, 2)!]), { multiReport: true })!.rows;
    expect(page(0x23)).toEqual([[0xf800, 0xf800, 0xf800], [0xf800, 0xf800]]);
    expect(page(0x24)).toEqual([[0xf800, 0xf800]]);
    expect(board.saves).toEqual([{ command: 0x08, profile: 2 }]);
  });
  test("reads the colour most keys use, ignoring unlit positions", async () => {
    const board = new FakeWooting();
    board.set(0x23, 0, encodeWootingRgbColors([[0, 0x001f, 0x001f, 0xf800]]));
    board.set(0x24, 0, encodeWootingRgbColors([[0, 0, 0, 0x001f]]));
    expect(await new WootingOps(board, 0).readRgbColor()).toBe(0x001f);
  });
});

describe("active profile", () => {
  test("reports the profile the keyboard is on right now", async () => {
    const board = new FakeWooting();
    board.active = 3;
    expect(await new WootingOps(board, 0).activeProfile()).toBe(3);
  });
});

// Wootility's own value check (functions `no` / `Zg`): bits 14-15 must equal 1, the low 14 bits are the depth.
const valid = (raw: number) => raw >> 14 === 1;

describe("4.0 mm", () => {
  test("is written as the largest valid depth, not as an overflow Wootility rejects", async () => {
    const board = new FakeWooting();
    board.set(0x27, 0, base(0x08, 0x80, 0xa0, 0x01, 0x18, 0x00));
    board.set(0x31, 0, []); board.set(0x3d, 0, []);
    const ops = new WootingOps(board, 0);
    await ops.setBase({ actuationMm: 4, rapidTriggerSensitivityMm: 4 });
    const k = getBytes(board.get(0x27, 0)!, 1)!;
    expect([valid(getVarint(k, 1)!), valid(getVarint(k, 4)!)]).toEqual([true, true]);
    await ops.setActuation([0x20], 4);
    const a = (await ops.readActuation()).overrides[0];
    expect(valid(a.actuationRaw)).toBe(true);
    expect(a.actuationMm).toBeCloseTo(4, 2);
    await ops.setRapid([0x20], { sensitivityMm: 4, continuous: false });
    expect(valid((await ops.readRapid()).groups[0].config!.primarySensitivityRaw!)).toBe(true);
  });
});

describe("keyboard-wide settings", () => {
  // Captured by OpenMouse from a real board: dim after 5 min, off after 10, Num Lock not inverted.
  const captured = [0x0a, 0x04, 0x08, 0x05, 0x10, 0x0a, 0x10, 0x00];
  test("reads and changes one setting, keeping the others, with the save flag on", async () => {
    const board = new FakeWooting();
    board.set(0x33, 0, captured);
    const ops = new WootingOps(board, 2);
    expect(await ops.readGlobal()).toMatchObject({ dimMinutes: 5, offMinutes: 10, debounceFilter: false, invertNumLock: false });
    await ops.setGlobal({ debounceFilter: true });
    expect(await ops.readGlobal()).toMatchObject({ dimMinutes: 5, offMinutes: 10, debounceFilter: true });
    await ops.setGlobal({ dimMinutes: 3 });
    expect(await ops.readGlobal()).toMatchObject({ dimMinutes: 3, offMinutes: 10, debounceFilter: true });
    expect(board.outputs[0]).toMatchObject({ command: 0x17, save: true });
  });
});

describe("profile name", () => {
  test("renames, keeps the profile's color, and refuses names Wootility would refuse", async () => {
    const board = new FakeWooting();
    board.set(0x37, 1, [0x0a, 0x03, 0x46, 0x50, 0x53, 0x12, 0x02, 0x08, 0x7f]); // "FPS" + color
    const ops = new WootingOps(board, 1);
    await ops.rename("Ranked");
    const b = board.get(0x37, 1)!;
    expect(new TextDecoder().decode(getBytes(b, 1)!)).toBe("Ranked");
    expect([...getBytes(b, 2)!]).toEqual([0x08, 0x7f]);
    await expect(ops.rename("x".repeat(31))).rejects.toThrow(/30/);
    await expect(ops.rename("  ")).rejects.toThrow(/name/i);
  });
});

describe("per-key colors", () => {
  test("only the chosen keys change, on the page that holds their row", async () => {
    const board = new FakeWooting();
    board.set(0x32, 0, core);
    board.set(0x23, 0, encodeWootingRgbColors([Array(21).fill(1), Array(21).fill(1), Array(21).fill(1)]));
    board.set(0x24, 0, encodeWootingRgbColors([Array(21).fill(1), Array(21).fill(1), Array(21).fill(1)]));
    const ops = new WootingOps(board, 0);
    await ops.setKeyColors({ 0x20: 0xf800, 0x61: 0x07e0 }); // Esc (row 1), A (row 3)
    const rows = await ops.readColors();
    expect([rows[1][0], rows[1][1], rows[3][1], rows[3][2]]).toEqual([0xf800, 1, 0x07e0, 1]);
  });
});

describe("effect options", () => {
  test("speed and direction are written and read back", async () => {
    const board = new FakeWooting();
    board.set(0x32, 0, core);
    const ops = new WootingOps(board, 0);
    await ops.setRgbEffect("wave", { speed: 40, direction: 1 });
    expect(await ops.readRgbLayer()).toMatchObject({ kind: "wave", speed: 40, direction: 1 });
  });
});

describe("tick rate", () => {
  test("is KBase field 6", async () => {
    const board = new FakeWooting();
    board.set(0x27, 0, base(0x08, 0x80, 0xa0, 0x01, 0x18, 0x00));
    await new WootingOps(board, 0).setBase({ tickRate: 2 });
    expect(getVarint(getBytes(board.get(0x27, 0)!, 1)!, 6)).toBe(2);
  });
});

describe("profile backup", () => {
  function full() {
    const board = new FakeWooting();
    board.set(0x27, 0, base(0x08, 0x80, 0xa0, 0x01, 0x18, 0x01));
    board.set(0x31, 0, []); board.set(0x3d, 0, []); board.set(0x32, 0, core);
    board.set(0x34, 0, akcBody([socdItem()]));
    for (const c of [0x23, 0x24]) board.set(c, 0, encodeWootingRgbColors([Array(21).fill(9), Array(21).fill(9), Array(21).fill(9)]));
    board.set(0x37, 0, [0x0a, 0x01, 0x41]);
    for (const c of [0x27, 0x31, 0x3d, 0x32, 0x34, 0x23, 0x24, 0x37]) board.set(c, 2, c === 0x34 ? [0x18, 0] : board.get(c, 0)!);
    return board;
  }
  test("a profile copied to another slot is the same there, and the source is untouched", async () => {
    const board = full();
    const src = new WootingOps(board, 0), dst = new WootingOps(board, 2);
    await src.setActuation([0x61], 0.5);
    const before = [...board.store].filter(([k]) => k.endsWith(":0")).map(([k, v]) => [k, [...v].join()]);
    const file = JSON.parse(JSON.stringify(await src.exportProfile("Main")));
    await importProfile(dst, file);
    expect((await dst.readActuation()).overrides).toEqual((await src.readActuation()).overrides);
    expect((await dst.readAkc()).combos).toHaveLength(1);
    expect((await dst.readColors())[0][0]).toBe(9);
    expect([...board.store].filter(([k]) => k.endsWith(":0")).map(([k, v]) => [k, [...v].join()])).toEqual(before);
  });
  test("a file that is not a hub backup, or is damaged, is refused before anything is written", async () => {
    const board = full(), ops = new WootingOps(board, 0);
    const good = JSON.parse(JSON.stringify(await ops.exportProfile("Main")));
    for (const bad of [null, {}, { ...good, kind: "x" }, { ...good, blocks: { ...good.blocks, base: "zz" } }, { ...good, blocks: { ...good.blocks, actuation: "0a05" } }]) {
      await expect(importProfile(ops, bad as never)).rejects.toThrow(/nothing was changed/i);
    }
    expect(board.outputs).toEqual([]);
  });
});
