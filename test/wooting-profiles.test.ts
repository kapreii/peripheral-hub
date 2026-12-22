import { describe, expect, test } from "vitest";
import { encodeWootingAkcItem, encodeWootingAkcPayload, encodeWootingRgbColors } from "@openmouse/keyboard-protocol/wooting";
import { FakeWooting } from "./fixtures/fake-wooting.ts";
import { WootingOps } from "../src/drivers/wooting/ops.ts";
import { decodeKeyMapping, encodeKeyMapping } from "../src/drivers/wooting/keymap.ts";
import { WOOTING_60HE_LAYOUT } from "../src/drivers/wooting/layout.ts";
import { getBytes, getVarint, setBytes, setVarint } from "../src/drivers/wooting/proto.ts";

const hex = (h: string) => Uint8Array.from(h.match(/../g)!, (x) => parseInt(x, 16));
const text = (b: Uint8Array | null) => new TextDecoder().decode(b ?? new Uint8Array());
const factory = () => { const m = Array.from({ length: 6 }, () => Array(21).fill(255)); for (const k of WOOTING_60HE_LAYOUT.flat()) m[k.matrix >> 5][k.matrix & 31] = k.defaultCode; return m; };
const socd = encodeWootingAkcItem({ keyIndex: 0x61, layer: 0, kind: "socd", payload: encodeWootingAkcPayload({ kind: "socd", secondaryKey: 0x63, socdMode: 4, inputBothOnBottomOut: false }) });

/** What a real 60HE (firmware 2.14.2) answered: one profile called "main", every other slot empty. */
function board60HE() {
  const board = new FakeWooting();
  board.count = 1;
  board.set(0x27, 0, hex("0a1408b386011001180020cd890128003002380148" + "00"));
  board.set(0x37, 0, hex("0a046d61696e120908ff0110ff0118ff011a087577753a636f6f6c"));
  board.set(0x32, 0, hex("0a1208ff0110ffff0318ff0f20ffff0328ffff032200"));
  board.set(0x29, 0, hex("0a0408001014"));
  board.set(0x31, 0, []); board.set(0x3d, 0, []);
  board.set(0x34, 0, [0x0a, socd.length, ...socd, 0x18, 1]);
  for (const c of [0x23, 0x24]) board.set(c, 0, encodeWootingRgbColors(Array.from({ length: 3 }, () => Array(21).fill(0x9f4a & 0xffff))));
  const main = factory(); main[2][1] = 55; // Q sends F1
  const fn = factory().map((r) => r.map(() => 255)); fn[1][1] = 200;
  board.layers = [[encodeKeyMapping(main), encodeKeyMapping(fn), new Uint8Array(), new Uint8Array()]];
  return board;
}
const nameOf = (board: FakeWooting, slot: number) => text(getBytes(board.get(0x37, slot) ?? new Uint8Array(), 1));
const everything = (board: FakeWooting, slot: number) => JSON.stringify([[...board.store].filter(([k]) => k.endsWith(`:${slot}`)).map(([k, v]) => [k, [...v].join()]).sort(), (board.layers[slot] ?? []).map((l) => [...l].join())]);
const block = (board: FakeWooting, slot: number) => [0x27, 0x29, 0x31, 0x3d, 0x34, 0x23, 0x24].map((c) => [...board.get(c, slot) ?? []].join());

describe("adding a profile", () => {
  test("a copy gets its own slot with everything in it, under its own name, and the first one stays as it was", async () => {
    const board = board60HE(), ops = new WootingOps(board, 0), before = everything(board, 0);
    board.lag = 2;
    expect(await ops.addProfile("Ranked", "copy")).toBe(1);
    expect(board.count).toBe(2);
    expect([nameOf(board, 0), nameOf(board, 1)]).toEqual(["main", "Ranked"]);
    expect(block(board, 1)).toEqual(block(board, 0));
    expect(board.layers[1].map((l) => [...l])).toEqual(board.layers[0].map((l) => [...l]));
    expect(text(getBytes(board.get(0x37, 1)!, 3))).toBe(text(getBytes(board.get(0x37, 0)!, 3))); // the icon goes along
    expect(everything(board, 0)).toBe(before);
  });
  test("a clean one has normal keys, 1.5 mm, no extras and white light, but keeps the Fn layers", async () => {
    const board = board60HE();
    await new WootingOps(board, 0).addProfile("Clean", "clean");
    const kbase = getBytes(board.get(0x27, 1)!, 1)!;
    expect([getVarint(kbase, 1), getVarint(kbase, 3), getVarint(kbase, 5)]).toEqual([16384 + 1.5 * 4096, 0, 0]);
    expect((await new WootingOps(board, 1).readAkc()).combos).toEqual([]);
    expect(decodeKeyMapping(board.layers[1][0])![2][1]).toBe(17); // Q is Q again
    expect(decodeKeyMapping(board.layers[1][1])![1][1]).toBe(200);
    expect(new Set((await new WootingOps(board, 1).readColors()).flat())).toEqual(new Set([0xffff]));
  });
  test("a clean one has Tachyon off in both places the keyboard keeps it", async () => {
    const board = board60HE();
    const with9 = [[5, 1], [9, 1]].reduce((k, [f, v]) => setVarint(k, f, v), getBytes(board.get(0x27, 0)!, 1)!);
    board.set(0x27, 0, setBytes(board.get(0x27, 0)!, 1, with9));
    await new WootingOps(board, 0).addProfile("Clean", "clean");
    const kbase = getBytes(board.get(0x27, 1)!, 1)!;
    expect([getVarint(kbase, 5), getVarint(kbase, 9)]).toEqual([0, 0]);
  });
  test("then it can be switched to, runs, and is edited on its own", async () => {
    const board = board60HE(), ops = new WootingOps(board, 0);
    const slot = await ops.addProfile("Ranked", "copy");
    await ops.activate(slot);
    expect(board.active).toBe(1);
    const next = new WootingOps(board, 1);
    expect(await next.runningDiffers()).toBeNull();
    const first = everything(board, 0);
    await next.commit(() => next.setActuation([0x61], 0.3));
    await next.commit(() => next.setRgbBrightness(50));
    expect(everything(board, 0)).toBe(first);
    await next.activate(0);
    expect(await ops.runningDiffers()).toBeNull();
    expect((await ops.readActuation()).overrides).toEqual([]);
  });
  test("four is the most, and the fifth is refused before anything is sent", async () => {
    const board = board60HE(), ops = new WootingOps(board, 0);
    for (const n of ["Two", "Three", "Four"]) await ops.addProfile(n, "copy");
    expect(await ops.profileCount()).toBe(4);
    const sent = board.outputs.length;
    await expect(ops.addProfile("Five", "copy")).rejects.toThrow(/4 profiles/);
    expect([board.count, board.outputs.length]).toEqual([4, sent]);
  });
  test("a name Wootility would refuse is refused before the slot is made", async () => {
    const board = board60HE(), ops = new WootingOps(board, 0);
    await expect(ops.addProfile("  ", "copy")).rejects.toThrow(/name/i);
    await expect(ops.addProfile("x".repeat(31), "copy")).rejects.toThrow(/30/);
    expect(board.count).toBe(1);
  });
  test("older firmware, which can't add profiles, says so", async () => {
    const board = board60HE();
    board.count = null;
    expect(await new WootingOps(board, 0).profileCount()).toBeNull();
    await expect(new WootingOps(board, 0).addProfile("Two", "copy")).rejects.toThrow(/firmware/i);
  });
  test("when filling it fails half-way, the half-made profile is taken away again", async () => {
    const board = board60HE(), ops = new WootingOps(board, 0), before = everything(board, 0);
    board.refuse = (read, profile) => profile === 1 && read === 0x34;
    await expect(ops.addProfile("Ranked", "copy")).rejects.toThrow(/removed again/);
    expect([board.count, everything(board, 0)]).toEqual([1, before]);
    expect(await ops.runningDiffers()).toBeNull();
  });
  test("a profile whose keys can't be read is never copied into a dead one", async () => {
    const board = board60HE(), ops = new WootingOps(board, 0);
    board.layers[0][0] = new Uint8Array();
    await expect(ops.addProfile("Ranked", "copy")).rejects.toThrow(/keys/i);
    expect(board.count).toBe(1);
  });
});

describe("deleting a profile", () => {
  async function three() {
    const board = board60HE(), ops = new WootingOps(board, 0);
    await ops.addProfile("Two", "copy"); await ops.addProfile("Three", "clean");
    await new WootingOps(board, 1).setActuation([0x61], 0.3);
    return board;
  }
  test("one in the middle: the later ones move up and nothing else changes", async () => {
    const board = await three(), first = everything(board, 0), last = block(board, 2);
    await new WootingOps(board, 0).removeProfile(1);
    expect(board.count).toBe(2);
    expect([nameOf(board, 0), nameOf(board, 1)]).toEqual(["main", "Three"]);
    expect([everything(board, 0), block(board, 1)]).toEqual([first, last]);
  });
  test("the one in use: the keyboard goes on with the one that took its place", async () => {
    const board = await three();
    await new WootingOps(board, 0).activate(2);
    await new WootingOps(board, 2).removeProfile(2);
    expect([board.count, board.active]).toEqual([2, 1]);
    expect(await new WootingOps(board, 1).runningDiffers()).toBeNull();
  });
  test("one before the one in use: the same profile stays in use", async () => {
    const board = await three();
    await new WootingOps(board, 0).activate(2);
    await new WootingOps(board, 2).removeProfile(0);
    expect([board.active, nameOf(board, board.active)]).toEqual([1, "Three"]);
  });
  test("the last one left can't be deleted", async () => {
    const board = board60HE();
    await expect(new WootingOps(board, 0).removeProfile(0)).rejects.toThrow(/last profile/i);
    expect(board.count).toBe(1);
  });
  test("when moving fails, no profile is lost", async () => {
    const board = await three();
    board.refuse = (read, profile) => profile === 1 && read === 0x27;
    await expect(new WootingOps(board, 0).removeProfile(1)).rejects.toThrow();
    expect([board.count, nameOf(board, 2)]).toEqual([3, "Three"]);
  });
});

describe("switching", () => {
  test("a slot that doesn't exist is refused", async () => {
    const board = board60HE();
    await expect(new WootingOps(board, 0).activate(1)).rejects.toThrow(/profile/i);
    expect(board.active).toBe(0);
  });
});
