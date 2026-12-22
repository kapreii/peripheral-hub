// @vitest-environment jsdom
import { describe, expect, test } from "vitest";
import { controllersFrom, padFor } from "../src/gear/controllers.ts";
import { createPadScreen } from "../src/gear/pad-screen.ts";
import { padScreen } from "../src/ui/pad-view.ts";

const hid = (vendorId: number, productId: number, usage: number, product = "") => ({ vendorId, productId, usagePage: 1, usage, product, manufacturer: "", interface: 0 });
const xbox = hid(0x045e, 0x0b13, 5, "Xbox Wireless Controller"), sense = hid(0x054c, 0x0ce6, 5, "DualSense Wireless Controller");
const XINPUT = "Xbox 360 Controller (XInput STANDARD GAMEPAD)", SENSE = "DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)";
function gamepad(id: string, over: object = {}) {
  const played: unknown[] = [];
  return { id, index: 0, connected: true, mapping: "standard", axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })), timestamp: 1, played, vibrationActuator: { effects: ["dual-rumble", "trigger-rumble"], playEffect: async (kind: string, o: object) => { played.push([kind, o]); return "complete"; } }, ...over };
}
function setup(raw = [xbox], pads: ReturnType<typeof gamepad>[] = [gamepad(XINPUT)], devices: unknown[] = []) {
  const root = document.createElement("div"), said: string[] = [], bad: string[] = []; let frame: (() => void) | null = null;
  const s = createPadScreen({ pads: () => pads as never, hid: { getDevices: async () => devices } as never, root, draw: () => { root.innerHTML = s.view ? padScreen(s.view) : ""; }, say: (t) => said.push(t), problem: (t) => bad.push(t), log: () => {}, frames: { request: (run) => { frame = run; return 1; }, cancel: () => { frame = null; } } });
  s.refresh(controllersFrom(raw));
  return { s, root, pads, said, bad, step: (n = 1) => { for (let i = 0; i < n; i++) frame?.(); }, looping: () => frame !== null };
}

describe("which controllers there are", () => {
  test("a keyboard or mouse that also reports a gamepad is not a controller", () => { expect(controllersFrom([hid(0x31e3, 0x1310, 6), hid(0x31e3, 0x1310, 5, "Wooting 60HE"), hid(0x3434, 1, 2), hid(0x3434, 1, 5)])).toEqual([]); });
  test("finds what Windows calls it by its ids, and an XInput one, which has none, by leaving out the others", () => {
    const [x] = controllersFrom([xbox]), [p] = controllersFrom([sense]), all = [gamepad(SENSE), null, gamepad(XINPUT)] as never; expect(padFor(p, all)?.id).toBe(SENSE); expect(padFor(x, all)?.id).toBe(XINPUT); expect(padFor(p, [gamepad(XINPUT)] as never)).toBeNull();
  });
});

describe("a controller's screen", () => {
  test("Windows shows a controller only after a press, so it asks for one", async () => { const { s, root, pads, step } = setup([xbox], []); await s.open("045e:0b13"); expect(root.textContent).toMatch(/Press any button/); pads.push(gamepad(XINPUT)); step(); expect(root.textContent).not.toMatch(/Press any button/); expect(root.querySelector("[data-pad]")).not.toBeNull(); });
  test("buttons, triggers and sticks move on the page without drawing it again", async () => {
    const { s, root, pads, step } = setup(); await s.open("045e:0b13"); step(); const a = root.querySelector<HTMLElement>('[data-pad-button="0"]')!, lt = root.querySelector<HTMLElement>('[data-pad-button="6"]')!, stick = root.querySelector<HTMLElement>('[data-pad-stick="0"]')!;
    Object.assign(pads[0].buttons[0], { pressed: true, value: 1 }); Object.assign(pads[0].buttons[6], { pressed: true, value: 0.5 }); pads[0].axes[0] = -0.5; step();
    expect(root.contains(a)).toBe(true); expect(a.hasAttribute("data-down")).toBe(true); expect(lt.style.getPropertyValue("--v")).toBe("0.5"); expect(stick.style.getPropertyValue("--x")).toBe("-0.5"); expect(root.querySelector('[data-axis="0"]')!.textContent).toBe("-0.50");
    Object.assign(pads[0].buttons[0], { pressed: false, value: 0 }); step(); expect(a.hasAttribute("data-down")).toBe(false); expect(a.hasAttribute("data-was")).toBe(true); // tried and working
  });
  test("a stick in the middle reads 0.00, never -0.00", async () => { const { s, root, pads, step } = setup(); await s.open("045e:0b13"); pads[0].axes = [-0.002, -0, 0, 0]; step(2); expect(["0", "1"].map((i) => root.querySelector(`[data-axis="${i}"]`)!.textContent)).toEqual(["0.00", "0.00"]); });
  test("one without the usual layout shows its buttons and axes as a list", async () => { const { s, root, step } = setup([hid(0x044f, 0xb10a, 4, "T.16000M")], [gamepad("T.16000M (Vendor: 044f Product: b10a)", { mapping: "", axes: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1.28], buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 })) })]); await s.open("044f:b10a"); step(); expect(root.querySelectorAll("[data-pad-button]")).toHaveLength(16); expect(root.querySelectorAll("[data-axis]")).toHaveLength(10); });
  test("drift: resting sticks are measured and judged", async () => { const { s, root, pads, step } = setup(); await s.open("045e:0b13"); step(); pads[0].axes = [0.12, 0, 0.02, 0]; await s.click("pad-rest", {} as never); step(200); expect(root.querySelector('[data-drift="left"]')!.textContent).toMatch(/12(\.0)? %/); expect(root.querySelector('[data-drift="left"]')!.textContent).toMatch(/drift/i); expect(root.querySelector('[data-drift="right"]')!.textContent).toMatch(/fine/i); });
  test("touching a stick during the measurement is said", async () => { const { s, root, pads, step } = setup(); await s.open("045e:0b13"); step(); await s.click("pad-rest", {} as never); step(50); pads[0].axes = [0.8, 0, 0, 0]; step(150); expect(root.querySelector('[data-drift="left"]')!.textContent).toMatch(/moved/); });
  test("circle test follows both sticks until it is ended", async () => { const { s, root, pads, step } = setup(); await s.open("045e:0b13"); step(); await s.click("pad-turn", {} as never); for (let i = 0; i <= 100; i++) { const a = (i / 100) * 2 * Math.PI; pads[0].axes = [Math.cos(a), Math.sin(a), 0, 0]; step(); } await s.click("pad-turn", {} as never); expect(root.querySelector('[data-round="left"]')!.textContent).toMatch(/0 %/); expect(root.querySelector('[data-round="right"]')!.textContent).toMatch(/not turned/); });
  test("rumble: each motor on its own, as strong as set; triggers only where the controller has them", async () => {
    const { s, root, pads, step } = setup(); await s.open("045e:0b13"); step(); await s.click("pad-rumble", { part: "strong" } as never); expect(pads[0].played[0]).toMatchObject(["dual-rumble", { strongMagnitude: 1, weakMagnitude: 0 }]); await s.click("pad-rumble", { part: "left" } as never); expect(pads[0].played[1]).toMatchObject(["trigger-rumble", { leftTrigger: 1, rightTrigger: 0 }]);
    expect(root.querySelectorAll('[data-action="pad-rumble"]')).toHaveLength(5); const none = setup([sense], [gamepad(SENSE, { vibrationActuator: null })]); await none.s.open("054c:0ce6"); none.step(); expect(none.root.querySelector('[data-action="pad-rumble"]')).toBeNull();
  });
  test("PlayStation and Nintendo buttons carry their own names", async () => { const { s, root, step } = setup([sense], [gamepad(SENSE)]); await s.open("054c:0ce6"); step(); expect(root.querySelector('[data-pad-button="0"]')!.getAttribute("aria-label")).toMatch(/Cross/); });
  test("leaving stops looking at it", async () => { const { s, step, looping } = setup(); await s.open("045e:0b13"); step(); expect(looping()).toBe(true); s.close(); expect(looping()).toBe(false); expect(s.view).toBeNull(); });
  test("unplugged: asks for a press again", async () => { const { s, root, pads, step } = setup(); await s.open("045e:0b13"); step(); pads.length = 0; step(); expect(root.textContent).toMatch(/Press any button/); });
});

describe("DualSense", () => {
  function dualSense(bluetooth = false) {
    const sent: [number, Uint8Array][] = [], heard = new Set<(e: unknown) => void>(), got: number[] = [];
    return { sent, got, vendorId: 0x054c, productId: 0x0ce6, opened: false, collections: [{ usagePage: 1, usage: 5, outputReports: [{ reportId: bluetooth ? 0x31 : 0x02 }] }], async open() { this.opened = true; }, async close() { this.opened = false; }, async sendReport(id: number, d: Uint8Array) { sent.push([id, d]); }, async receiveFeatureReport(id: number) { got.push(id); return new DataView(new ArrayBuffer(41)); }, addEventListener(_: string, f: (e: unknown) => void) { heard.add(f); }, removeEventListener(_: string, f: (e: unknown) => void) { heard.delete(f); }, say(reportId: number, b: Uint8Array) { for (const f of heard) f({ reportId, data: new DataView(b.buffer) }); } };
  }
  test("light and trigger feel go out, and its battery comes in", async () => {
    const d = dualSense(), { s, root, step } = setup([sense], [gamepad(SENSE)], [d]); await s.open("054c:0ce6"); step(); const b = new Uint8Array(63); b[52] = 0x06; d.say(1, b); expect(root.querySelector("[data-pad-battery]")!.textContent).toMatch(/65\s?%/);
    const color = document.createElement("input"); color.value = "#ff0000"; await s.change("pad-light", color); expect([d.sent[0][0], d.sent[0][1][44], d.sent[0][1][45]]).toEqual([2, 255, 0]); const feel = document.createElement("select"); feel.innerHTML = `<option value="gun">`; await s.change("pad-feel", feel); expect(d.sent[1][1][10]).toBe(0x25);
    s.close(); await Promise.resolve(); expect(d.sent.at(-1)![1][10]).toBe(0x05); // the triggers are loose again
  });
  test("over Bluetooth it is first asked for its full report", async () => { const d = dualSense(true), { s, step } = setup([sense], [gamepad(SENSE)], [d]); await s.open("054c:0ce6"); step(); expect(d.got).toEqual([0x05]); const color = document.createElement("input"); color.value = "#0000ff"; await s.change("pad-light", color); expect(d.sent[0][0]).toBe(0x31); });
  test("another controller has none of it", async () => { const { s, root, step } = setup(); await s.open("045e:0b13"); step(); expect(root.querySelector('[data-edit="pad-light"]')).toBeNull(); });
});
