import { expect, test } from "vitest";
import { keymapTransport } from "../src/drivers/wooting/transport.ts";

function stubClient(reply: Uint8Array | null) {
  const probes: number[][] = [];
  const outputs: unknown[] = [];
  const client = {
    commandLock: Promise.resolve(),
    async probeRawCommand(buffer: Uint8Array) { probes.push([...buffer]); return reply; },
    async sendOutput(packet: unknown) { outputs.push(packet); },
  };
  return { client, probes, outputs };
}

test("reads a layer with feature 0x30 for the profile it was asked for and returns the reply body", async () => {
  // ARM reply: magic, cmd, status, u16 length, body.
  const reply = Uint8Array.from([0xd1, 0xda, 0x30, 0x88, 0x03, 0x00, 0x0a, 0x01, 0xff]);
  const { client, probes } = stubClient(reply);
  const body = await keymapTransport(client as never, 2).readLayerBody(1);
  expect(probes).toEqual([[1, 0xd1, 0xda, 0x30, 0x02, 0x00, 0x01, 0x00]]);
  expect([...body!]).toEqual([0x0a, 0x01, 0xff]);
});

test("a missing reply reads as null", async () => {
  const { client } = stubClient(null);
  expect(await keymapTransport(client as never, 0).readLayerBody(0)).toBeNull();
});

test("writes go through the driver's output path", async () => {
  const { client, outputs } = stubClient(null);
  const packet = { reportId: 1, data: new Uint8Array(32) };
  await keymapTransport(client as never, 0).sendOutput(packet);
  expect(outputs).toEqual([packet]);
});

import { hubIo } from "../src/drivers/wooting/transport.ts";

test("hub io places Wootility's parameter as selector, param1, param2 in bytes 4-7", async () => {
  const { client, probes } = stubClient(null);
  await hubIo(client as never).query(0x34, 2 | (5 << 16));
  expect(probes).toEqual([[1, 0xd1, 0xda, 0x34, 0x02, 0x00, 0x05, 0x00]]);
});

test("hub io save sends the save command for that profile and reports whether the board accepted", async () => {
  const ok = stubClient(Uint8Array.from([0xd1, 0xda, 0x35, 0x88, 0, 0]));
  expect(await hubIo(ok.client as never).save(0x35, 2)).toBe(true);
  expect(ok.probes[0].slice(1, 5)).toEqual([0xd1, 0xda, 0x35, 0x02]);
  const refused = stubClient(Uint8Array.from([0xd1, 0xda, 0x35, 0x66, 0, 0]));
  expect(await hubIo(refused.client as never).save(0x35, 0)).toBe(false);
});

test("hub io outputs go through the driver's output path", async () => {
  const { client, outputs } = stubClient(null);
  const packet = { reportId: 2, data: new Uint8Array(62) };
  await hubIo(client as never).output(packet);
  expect(outputs).toEqual([packet]);
});
