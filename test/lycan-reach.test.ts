import { beforeEach, describe, expect, test, vi } from "vitest";
import { LycanClient } from "../src/drivers/lycan/client.ts";
import { reachLycan } from "../src/drivers/lycan/reach.ts";
import { ADDR } from "../src/drivers/lycan/protocol.ts";
import { FakeLycan } from "./fixtures/fake-lycan.ts";

// A Lycan on its cable is a USB device of its own, next to the receiver that stays plugged in.
const made = new Map<HIDDevice, LycanClient>();
const clientFor = (d: HIDDevice) => made.get(d) ?? made.set(d, new LycanClient(d, { timeoutMs: 30, retries: 0 })).get(d)!;
const pair = () => { const cable = new FakeLycan(0x4719), receiver = new FakeLycan(); for (const m of [cable, receiver]) { m.setValue(ADDR.pollingRate, 1); m.setValue(ADDR.stageCount, 1); } return { cable, receiver }; };
beforeEach(() => made.clear());

describe("reaching a mouse that is plugged in twice", () => {
  test("the cable, when the mouse has moved to it and the receiver only speaks for itself", async () => {
    const { cable, receiver } = pair(); receiver.mouseGone = true;
    expect((await reachLycan([receiver.asHid(), cable.asHid()], clientFor, 30)).device).toBe(cable);
  });
  test("the receiver, when the cable only charges", async () => {
    const { cable, receiver } = pair(); cable.silent = true;
    const got = await reachLycan([cable.asHid(), receiver.asHid()], clientFor, 30);
    expect(got.device).toBe(receiver);
    expect((await got.client.readState()).pollingHz).toBe(1000);
  });
  test("a way that can't even be opened is passed over", async () => {
    const { cable, receiver } = pair(); cable.open = async () => { throw new Error("busy"); };
    expect((await reachLycan([cable.asHid(), receiver.asHid()], clientFor, 30)).device).toBe(receiver);
  });
  test("asking only reads", async () => {
    const { cable, receiver } = pair(); cable.silent = true;
    await reachLycan([cable.asHid(), receiver.asHid()], clientFor, 30);
    expect([...cable.sent, ...receiver.sent].every((p) => p[0] === 0x08)).toBe(true);
  });
  test("a single way is used as it is, with all the patience a sleeping mouse needs", async () => {
    const { receiver } = pair(); receiver.silent = true;
    expect((await reachLycan([receiver.asHid()], clientFor, 30)).device).toBe(receiver);
    expect(receiver.sent).toHaveLength(0);
  });
  test("nobody answers: says so", async () => {
    const { cable, receiver } = pair(); cable.silent = receiver.silent = true;
    await expect(reachLycan([cable.asHid(), receiver.asHid()], clientFor, 30)).rejects.toThrow(/did not answer/);
  });
});
