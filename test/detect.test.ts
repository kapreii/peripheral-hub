import { describe, expect, test } from "vitest";
import { detect } from "../src/core/detect.ts";
import { asHid, genericKeyboard, lycanReceiver, lycanWired, wooting60hePlus } from "./fixtures/hid.ts";

describe("detect", () => {
  test("nothing granted means empty slots", () => {
    expect(detect([])).toEqual({ keyboard: null, mouse: null, other: [] });
  });

  test("a 60HE+ fills the keyboard slot with its config interface", () => {
    const hids = asHid(wooting60hePlus());
    const { keyboard } = detect(hids);
    expect(keyboard?.identity.model).toBe("60HE+");
    expect(keyboard?.configurable).toBe(true);
    expect(keyboard?.handle).toBe(hids[2]); // the 0xff55 config collection
  });

  test("a wired Lycan fills the mouse slot with its config interface", () => {
    const hids = asHid(lycanWired());
    const { mouse } = detect(hids);
    expect(mouse?.identity.model).toBe("Lycan");
    expect(mouse?.configurable).toBe(true);
    expect(mouse?.handle).toBe(hids[1]); // the 0xff02 report-8 collection
  });

  test("a Lycan that is charging is there twice: the cable comes first, the receiver stays in reach", () => {
    for (const plugged of [[...lycanWired(), ...lycanReceiver()], [...lycanReceiver(), ...lycanWired()]]) {
      const { mouse } = detect(asHid(plugged));
      expect(mouse?.identity.model).toBe("Lycan");
      expect(mouse?.ways.map((d) => d.productId)).toEqual([0x4718, 0x3854]);
      expect(mouse?.handle).toBe(mouse?.ways[0]);
    }
  });

  test("both devices together fill both slots", () => {
    const state = detect(asHid([...wooting60hePlus(), ...lycanWired()]));
    expect(state.keyboard?.identity.brand).toBe("Wooting");
    expect(state.mouse?.identity.brand).toBe("G-Wolves");
  });

  test("a known model whose config interface was not granted is not configurable", () => {
    const bootOnly = asHid(wooting60hePlus().slice(0, 1));
    const { keyboard } = detect(bootOnly);
    expect(keyboard?.identity.model).toBe("60HE+");
    expect(keyboard?.configurable).toBe(false);
    expect(keyboard?.handle).toBeNull();
  });

  test("an unknown device is listed under other by its product name", () => {
    const state = detect(asHid(genericKeyboard()));
    expect(state.keyboard).toBeNull();
    expect(state.other).toEqual([{ name: "Some Keyboard", vendorId: 0x046d, productId: 0xc33f }]);
  });
});
