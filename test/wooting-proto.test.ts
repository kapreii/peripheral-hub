import { describe, expect, test } from "vitest";
import { getBytes, getVarint, protoFields, setBytes, setVarint } from "../src/drivers/wooting/proto.ts";

const b = (...v: number[]) => Uint8Array.from(v);

describe("protobuf field patching that keeps unknown fields", () => {
  test("lists fields in order with their raw bytes", () => {
    const fields = protoFields(b(0x08, 0x96, 0x01, 0x12, 0x02, 0xaa, 0xbb));
    expect(fields.map((f) => f.field)).toEqual([1, 2]);
    expect(fields[0].int).toBe(150);
    expect([...fields[1].bytes!]).toEqual([0xaa, 0xbb]);
  });
  test("replaces a varint in place, leaving every other byte as it was", () => {
    const msg = b(0x08, 0x01, 0x28, 0x00, 0x48, 0x02);
    expect([...setVarint(msg, 5, 1)]).toEqual([0x08, 0x01, 0x28, 0x01, 0x48, 0x02]);
  });
  test("appends a varint field the message does not have yet", () => {
    expect([...setVarint(b(0x08, 0x01), 5, 1)]).toEqual([0x08, 0x01, 0x28, 0x01]);
  });
  test("replaces a length-delimited field and keeps fields after it", () => {
    const msg = b(0x0a, 0x02, 0x08, 0x01, 0x10, 0x07);
    expect([...setBytes(msg, 1, b(0x08, 0x7f, 0x28, 0x01))]).toEqual([0x0a, 0x04, 0x08, 0x7f, 0x28, 0x01, 0x10, 0x07]);
  });
  test("reads nested values", () => {
    const msg = b(0x0a, 0x02, 0x28, 0x01);
    expect(getVarint(getBytes(msg, 1)!, 5)).toBe(1);
    expect(getVarint(msg, 9)).toBeNull();
  });
  test("rejects a truncated message instead of guessing", () => {
    expect(() => protoFields(b(0x0a, 0x05, 0x01))).toThrow(/truncated/i);
  });
});
