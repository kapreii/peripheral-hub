import { describe, expect, test } from "vitest";
import { WOOTING_60HE_LAYOUT, keyByMatrix } from "../src/drivers/wooting/layout.ts";

const keys = WOOTING_60HE_LAYOUT.flat();

describe("60HE layout", () => {
  test("has the 61 keys of a 60% ANSI board in 5 rows", () => {
    expect(WOOTING_60HE_LAYOUT.map((r) => r.length)).toEqual([14, 14, 13, 12, 8]);
  });
  test("every key has its own matrix index", () => {
    const idx = keys.map((k) => k.matrix);
    expect(new Set(idx).size).toBe(61);
  });
  test("Esc is matrix 0x20 and Right Ctrl 0xad, the two keys in OpenMouse's 60HE+ capture", () => {
    expect(keyByMatrix(0x20)?.label).toBe("Esc");
    expect(keyByMatrix(0xad)?.label).toBe("R-Ctrl");
  });
  test("A and D are 0x61 and 0x63, as in OpenMouse's captured SOCD A/D binding", () => {
    expect(keyByMatrix(0x61)?.label).toBe("A");
    expect(keyByMatrix(0x63)?.label).toBe("D");
  });
  test("the key between R-Alt and R-Ctrl is matrix 0xab, as in the captured Toggle Key on Menu", () => {
    expect(keyByMatrix(0xab)?.label).toBe("Menu");
  });
  test("each key knows its factory code from Wootility's key table", () => {
    const code = (label: string) => keys.find((k) => k.label === label)?.defaultCode;
    expect([code("Esc"), code("A"), code("Space"), code("Fn 1"), code("Caps"), code("Backspace")]).toEqual([38, 1, 41, 231, 54, 39]);
  });
  test("rows are 15 units wide like the real board", () => {
    for (const row of WOOTING_60HE_LAYOUT) expect(row.reduce((s, k) => s + k.width, 0)).toBeCloseTo(15);
  });
});
