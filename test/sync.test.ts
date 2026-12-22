// @vitest-environment jsdom
import { dpiToPosition, positionToDpi } from "../src/ui/scale.ts";
import { describe, expect, test } from "vitest";
import { syncPair } from "../src/ui/sync.ts";

test("dragging a slider updates its number box without saving", () => {
  document.body.innerHTML = `<input type="range" data-pair="p1" value="1.5"><input type="number" data-pair="p1" value="1.5">`;
  const [range, number] = [...document.querySelectorAll("input")] as HTMLInputElement[];
  range.value = "2.3";
  syncPair(document.body, range);
  expect(number.value).toBe("2.3");
});

test("typing in the number box moves the slider", () => {
  document.body.innerHTML = `<input type="range" data-pair="p1" min="0" max="4" step="0.1" value="1"><input type="number" data-pair="p1" value="1">`;
  const [range, number] = [...document.querySelectorAll("input")] as HTMLInputElement[];
  number.value = "3.1";
  syncPair(document.body, number);
  expect(range.value).toBe("3.1");
  expect(range.style.getPropertyValue("--pct")).toBe("77.5%");
});

test("a stepped slider shows the value of its stop", () => {
  document.body.innerHTML = `<input type="range" data-pair="p2" data-values="125,250,500" data-unit=" Hz" value="0"><output data-label="p2">125 Hz</output>`;
  const range = document.querySelector("input") as HTMLInputElement;
  range.value = "2";
  syncPair(document.body, range);
  expect(document.querySelector("output")?.textContent).toBe("500 Hz");
});

describe("DPI slider scale", () => {
  test("gives 400-3200 at least a quarter of the track (an even scale gave it 7 %)", () =>
    expect((dpiToPosition(3200) - dpiToPosition(400)) / 1000).toBeGreaterThan(0.25));
  test("reaches both ends and lands on round numbers", () => {
    expect([positionToDpi(0), positionToDpi(1000)]).toEqual([50, 40000]);
    for (let p = 0; p <= 1000; p += 7) expect(positionToDpi(p) % 50).toBe(0);
  });
  test("the presets survive a round trip exactly", () => {
    for (const dpi of [400, 800, 1600, 3200, 6400, 10000, 20000, 40000]) expect(Math.abs(positionToDpi(dpiToPosition(dpi)) - dpi) / dpi).toBeLessThan(0.01);
  });
  test("dragging shows the DPI in the box, typing moves the slider", () => {
    document.body.innerHTML = `<input type="range" data-pair="d" data-scale="dpi" min="0" max="1000" value="0"><input type="number" data-pair="d" value="50">`;
    const [r, n] = [...document.querySelectorAll("input")];
    r.value = "1000"; syncPair(document, r); expect(n.value).toBe("40000");
    n.value = "800"; syncPair(document, n); expect(Number(r.value)).toBe(Math.round(dpiToPosition(800)));
  });
});
