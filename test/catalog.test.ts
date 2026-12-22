import { describe, expect, test } from "vitest";
import { identify } from "../src/core/catalog.ts";

describe("identify", () => {
  test("Wooting 60HE+ variant PID 0x1322 is a configurable Wooting keyboard", () => {
    expect(identify(0x31e3, 0x1322)).toEqual({
      kind: "keyboard", brand: "Wooting", model: "60HE+", driver: "wooting", layout: "60he",
    });
  });

  test("Wooting 60HE (ARM) base PID 0x1310 is identified", () => {
    expect(identify(0x31e3, 0x1310)?.model).toBe("60HE (ARM)");
  });

  test("Wooting 60HE v2 PID 0x1340 is identified", () => {
    expect(identify(0x31e3, 0x1340)?.model).toBe("60HE v2");
  });

  test("G-Wolves Lycan wired PID 0x4718 is a configurable mouse", () => {
    expect(identify(0x33e4, 0x4718)).toEqual({
      kind: "mouse", brand: "G-Wolves", model: "Lycan", driver: "gwolves", layout: null,
    });
  });

  test("G-Wolves 8K receiver is a mouse whose model the handshake resolves", () => {
    expect(identify(0x33e4, 0x3854)).toEqual({
      kind: "mouse", brand: "G-Wolves", model: "8K receiver", driver: "gwolves", layout: null,
    });
  });

  test("unknown Wooting PID is still a Wooting keyboard without a driver", () => {
    expect(identify(0x31e3, 0x9990)).toEqual({
      kind: "keyboard", brand: "Wooting", model: "Unknown Wooting (PID 0x9990)", driver: null, layout: null,
    });
  });

  test("only the 60HE family uses the 60HE picture and factory keys", () => {
    const layout = (pid: number) => identify(0x31e3, pid)?.layout;
    expect([0x1310, 0x1320, 0x1340].map(layout)).toEqual(["60he", "60he", "60he"]);
    expect([0x1230, 0x1400, 0x1410, 0x1500, 0x1510].map(layout)).toEqual([null, null, null, null, null]);
  });

  test("unrelated vendor returns null", () => {
    expect(identify(0x046d, 0xc08b)).toBeNull();
  });
});
