import { describe, expect, test } from "vitest";
import { RemapService, type KeymapTransport } from "../src/drivers/wooting/remap.ts";
import { decodeKeyMapping, encodeKeyMapping } from "../src/drivers/wooting/keymap.ts";
import { WOOTING_60HE_LAYOUT } from "../src/drivers/wooting/layout.ts";

const ESC = 0x20, FN = 0xae;
/** Factory main layer: 6 matrix rows x 21 columns, 255 where no key is fitted. */
function factoryMain(): number[][] {
  const rows = Array.from({ length: 6 }, () => Array(21).fill(255));
  for (const k of WOOTING_60HE_LAYOUT.flat()) rows[k.matrix >> 5][k.matrix & 31] = k.defaultCode;
  return rows;
}

/** Simulated keyboard: stores each layer's KeyMapping body and applies 0x14 writes. */
function fakeBoard(layers: number[][][]) {
  const bodies = layers.map((rows) => encodeKeyMapping(rows));
  const writes: { reportId: number; data: Uint8Array }[] = [];
  let ignoreWrites = false, lag = 0;
  let late: { layer: number; body: Uint8Array; after: number }[] = [];
  const transport: KeymapTransport = {
    async readLayerBody(layer) {
      for (const w of late) if (w.after-- <= 0) bodies[w.layer] = w.body;
      late = late.filter((w) => w.after >= 0);
      return bodies[layer] ?? null;
    },
    async wait() {},
    async sendOutput(packet) {
      writes.push(packet);
      if (ignoreWrites) return;
      const d = packet.data;
      const layer = d[4], len = d[7] | (d[8] << 8);
      if (lag) late.push({ layer, body: d.slice(9, 9 + len), after: lag });
      else bodies[layer] = d.slice(9, 9 + len);
    },
  };
  return { transport, writes, bodies, ignore: () => { ignoreWrites = true; }, lagBy: (n: number) => { lag = n; } };
}

describe("RemapService", () => {
  test("reads main and Fn layers as matrix rows", async () => {
    const board = fakeBoard([factoryMain(), []]);
    const svc = new RemapService(board.transport, { profileIndex: 0 });
    const layers = await svc.readLayers(2);
    expect(layers[0]![ESC >> 5][ESC & 31]).toBe(38);
    expect(layers[1]).toEqual([]);
  });

  test("remapping a key writes the layer once and confirms it by reading back", async () => {
    const board = fakeBoard([factoryMain(), []]);
    const svc = new RemapService(board.transport, { profileIndex: 0 });
    await svc.setKey(0, ESC, 50); // Esc -> Tilde
    expect(board.writes).toHaveLength(1);
    expect(board.writes[0].data[2]).toBe(0x14);
    expect(decodeKeyMapping(board.bodies[0])![1][0]).toBe(50);
  });

  test("a Fn-layer binding on an empty layer creates the layer", async () => {
    const board = fakeBoard([factoryMain(), []]);
    const svc = new RemapService(board.transport, { profileIndex: 0 });
    await svc.setKey(1, ESC, 50);
    const fn = decodeKeyMapping(board.bodies[1])!;
    expect(fn).toHaveLength(6);
    expect(fn[1][0]).toBe(50);
    expect(fn[2][0]).toBe(255);
  });

  test("refuses to write when it cannot reproduce the board's own layer bytes", async () => {
    const board = fakeBoard([factoryMain()]);
    board.bodies[0] = Uint8Array.from([0x0a, 0x02, 0x10, 0x01]); // a shape we do not understand
    const svc = new RemapService(board.transport, { profileIndex: 0 });
    await expect(svc.setKey(0, ESC, 50)).rejects.toThrow(/could not verify/i);
    expect(board.writes).toEqual([]);
  });

  test("waits for a board that accepts a write before showing it", async () => {
    const board = fakeBoard([factoryMain()]);
    board.lagBy(3);
    await new RemapService(board.transport, { profileIndex: 0 }).setKey(0, ESC, 50);
    expect(decodeKeyMapping(board.bodies[0])![1][0]).toBe(50);
  });

  test("a board that stores the layer without its empty tail still counts as saved", async () => {
    const board = fakeBoard([factoryMain(), []]);
    const send = board.transport.sendOutput;
    board.transport.sendOutput = async (p) => {
      await send(p);
      board.bodies[1] = encodeKeyMapping(decodeKeyMapping(board.bodies[1])!.slice(0, 2)); // rows 2-5 were all "no key"
    };
    await new RemapService(board.transport, { profileIndex: 0 }).setKey(1, ESC, 50);
    expect(decodeKeyMapping(board.bodies[1])![1][0]).toBe(50);
  });

  test("a missed reply is retried", async () => {
    const board = fakeBoard([factoryMain()]);
    const read = board.transport.readLayerBody;
    let misses = 2;
    board.transport.readLayerBody = async (l) => (misses-- > 0 ? null : read(l));
    const [main] = await new RemapService(board.transport, { profileIndex: 0 }).readLayers(1);
    expect(main).not.toBeNull();
  });

  test("nothing is written when the key already has that code", async () => {
    const board = fakeBoard([factoryMain()]);
    await new RemapService(board.transport, { profileIndex: 0 }).setKey(0, ESC, 38);
    expect(board.writes).toEqual([]);
  });

  test("reports an error when the board does not keep the change", async () => {
    const board = fakeBoard([factoryMain()]);
    board.ignore();
    const svc = new RemapService(board.transport, { profileIndex: 0 });
    await expect(svc.setKey(0, ESC, 50)).rejects.toThrow(/kept/);
  });

  test("refuses unknown key codes", async () => {
    const board = fakeBoard([factoryMain()]);
    const svc = new RemapService(board.transport, { profileIndex: 0 });
    await expect(svc.setKey(0, ESC, 250)).rejects.toThrow(/not a Wooting key/);
    expect(board.writes).toEqual([]);
  });

  test("never removes the last Fn key from the main layer while an Fn layer has bindings", async () => {
    const fnLayer = Array.from({ length: 6 }, () => Array(21).fill(255));
    fnLayer[1][1] = 55; // F1 on the 1 key
    const board = fakeBoard([factoryMain(), fnLayer]);
    const svc = new RemapService(board.transport, { profileIndex: 0 });
    await expect(svc.setKey(0, FN, 1)).rejects.toThrow(/Fn/);
    expect(board.writes).toEqual([]);
  });

  test("restoring the main layer writes the factory codes", async () => {
    const main = factoryMain();
    main[1][0] = 50;
    const board = fakeBoard([main]);
    const svc = new RemapService(board.transport, { profileIndex: 0 });
    await svc.restoreDefaultMain();
    expect(decodeKeyMapping(board.bodies[0])).toEqual(factoryMain());
  });
});
