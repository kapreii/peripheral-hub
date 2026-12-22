// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from "vitest";
import { LiveKeys } from "../src/live/live-keys.ts";
import { Painter } from "../src/live/painter.ts";

let frames: FrameRequestCallback[] = [];
const g = { strokes: 0, stroke() { this.strokes++; }, clearRect() {}, setLineDash() {}, beginPath() {}, moveTo() {}, lineTo() {} };
beforeEach(() => {
  vi.useFakeTimers(); frames = []; g.strokes = 0; document.body.innerHTML = "";
  vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => frames.push(f));
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  HTMLCanvasElement.prototype.getContext = (() => g) as never;
});
const setup = (html: string) => { document.body.innerHTML = html; const live = new LiveKeys(() => 2), p = new Painter(document.body, live, () => 2); p.attach(); return { live, p }; };
const frame = (t: number) => { const now = frames.splice(0); for (const f of now) f(t); };

test("a screen without keys or a mouse never asks for a single frame", () => {
  const { p } = setup("<main>home</main>");
  expect([p.watchesKeys, p.watchesPointer]).toEqual([false, false]); expect(frames).toHaveLength(0);
});
test("the travel graph takes a handful of strokes, however long the history is", () => {
  const { live, p } = setup('<div data-live="97"></div><div data-live-panel></div><canvas data-live-trace></canvas>');
  for (let i = 0; i < 200; i++) { live.frame([{ matrix: 97, mm: (i % 40) / 10, actuated: null }]); p.wake(); frame(i * 16); }
  g.strokes = 0; live.frame([{ matrix: 97, mm: 3, actuated: null }]); p.wake(); frame(3300);
  expect(g.strokes).toBeGreaterThan(1); expect(g.strokes).toBeLessThanOrEqual(3);
});
test("raw mouse movement is only wanted while reports are tracked", () => {
  expect(setup('<i data-part="left"></i>').p.watchesReports).toBe(false);
  expect(setup('<i data-part="left"></i><b data-rate></b>').p.watchesReports).toBe(true);
});
test("the report rate is written about 8 times a second, not on every frame", () => {
  const { p } = setup('<b data-rate></b><i data-rate-max></i>');
  frame(0);
  const el = document.querySelector("[data-rate]")!; let writes = 0;
  new MutationObserver(() => {}).observe(el, { childList: true });
  const text = Object.getOwnPropertyDescriptor(Node.prototype, "textContent")!;
  Object.defineProperty(el, "textContent", { set(v) { writes++; text.set!.call(this, v); }, get() { return text.get!.call(this); } });
  for (let t = 0; t < 1000; t++) { p.raw({ timeStamp: performance.now() } as PointerEvent); vi.advanceTimersByTime(1); }
  expect(writes).toBeGreaterThan(0); expect(writes).toBeLessThan(12); expect(el.textContent).toBe("1000"); expect(frames).toHaveLength(0);
});
test("light previews advance 12 times a second, only when there is one and the hub is in front", () => {
  const front = vi.spyOn(document, "hasFocus").mockReturnValue(true);
  setup('<div class="kb" data-effect="wave"></div>');
  const el = document.querySelector<HTMLElement>(".kb")!, seen = new Set<string>();
  for (let t = 0; t < 1000; t += 10) { vi.advanceTimersByTime(10); seen.add(el.style.getPropertyValue("--now")); }
  expect(seen.size).toBeGreaterThanOrEqual(11); expect(seen.size).toBeLessThanOrEqual(14);
  front.mockReturnValue(false); vi.advanceTimersByTime(200); const held = el.style.getPropertyValue("--now"); vi.advanceTimersByTime(2000);
  expect(el.style.getPropertyValue("--now")).toBe(held);
  setup('<div class="kb" data-effect="static"></div>'); vi.advanceTimersByTime(500);
  expect(vi.getTimerCount()).toBe(0);
});
