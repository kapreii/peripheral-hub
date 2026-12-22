// Everything a controller's screen does. Buttons and sticks are written straight into the page, picture by picture, and
// only while the screen is open.
import { driftOf, padFor, padKind, roundness, type Controller, type PadKind, type Point } from "./controllers.ts";
import { dualSenseLight, dualSenseTrigger, isDualSense, readDualSense, type OutReport, type TriggerFeel } from "../drivers/sony/dualsense.ts";

export type RumblePart = "strong" | "weak" | "left" | "right" | "all";
export interface SenseView { color: string; feel: TriggerFeel; battery: { percent: number; charging: boolean } | null; error: string | null }
type Side = "left" | "right"; export type Drift = number | "moved" | "zero";
export interface PadView {
  controller: Controller; /** What Windows gives, after the first press. */ pad: { kind: PadKind; standard: boolean; buttons: number; axes: number; rumble: { motors: boolean; triggers: boolean } } | null;
  measuring: "rest" | "turn" | null; drift: Record<Side, Drift> | null; round: Record<Side, { average: number | null; turn: number }> | null;
  power: number; sense: SenseView | null;
}
interface Frames { request(run: () => void): number; cancel(id: number): void }
interface Parts { pads(): readonly (Gamepad | null)[]; hid?: Pick<HID, "getDevices">; root: HTMLElement; draw(): void; say(text: string): void; problem(text: string): void; log(text: string): void; frames?: Frames }
type Motor = { effects?: string[]; playEffect(kind: string, o: object): Promise<string> };

/** Pictures looked at while the sticks rest: two seconds at 60 a second. */
const REST = 120, RUMBLE_MS = 700;

export function createPadScreen({ pads, hid, root, draw, say, problem, log, frames = { request: (run) => requestAnimationFrame(run), cancel: (id) => cancelAnimationFrame(id) } }: Parts) {
  let controllers: Controller[] = [], view: PadView | null = null, loop: number | null = null, shape = "", seen: Record<Side, Point[]> = { left: [], right: [] };
  let sense: HIDDevice | null = null, bluetooth = false, seq = 0, deaf: (() => void) | null = null;

  const stick = (p: Gamepad, side: Side): Point => (side === "left" ? [p.axes[0] ?? 0, p.axes[1] ?? 0] : [p.axes[2] ?? 0, p.axes[3] ?? 0]);
  const motor = (p: Gamepad | null) => (p as unknown as { vibrationActuator?: Motor | null } | null)?.vibrationActuator ?? null;
  const current = () => (view ? padFor(view.controller, pads()) : null);

  function tick() {
    loop = null; const v = view; if (!v) return; const p = current();
    const has = motor(p)?.effects ?? (motor(p) ? ["dual-rumble"] : []), next = p && { kind: padKind(p.id), standard: p.mapping === "standard", buttons: p.buttons.length, axes: p.axes.length, rumble: { motors: has.includes("dual-rumble"), triggers: has.includes("trigger-rumble") } };
    if (JSON.stringify(next) !== shape) { shape = JSON.stringify(next); v.pad = next; if (!p) v.measuring = null; draw(); }
    if (p) { paint(p); measure(p, v); }
    if (view) loop = frames.request(tick);
  }
  function paint(p: Gamepad) {
    p.buttons.forEach((b, i) => { for (const e of root.querySelectorAll<HTMLElement>(`[data-pad-button="${i}"]`)) { e.toggleAttribute("data-down", b.pressed); if (b.pressed) e.setAttribute("data-was", ""); e.style.setProperty("--v", String(Math.round(b.value * 100) / 100)); } });
    p.axes.forEach((a, i) => { const e = root.querySelector(`[data-axis="${i}"]`), t = a.toFixed(2).replace("-0.00", "0.00"); if (e && e.textContent !== t) e.textContent = t; });
    for (const [i, side] of (["left", "right"] as const).entries()) { const [x, y] = stick(p, side), e = root.querySelector<HTMLElement>(`[data-pad-stick="${i}"]`); e?.style.setProperty("--x", String(Math.round(x * 1000) / 1000)); e?.style.setProperty("--y", String(Math.round(y * 1000) / 1000)); }
  }
  function measure(p: Gamepad, v: PadView) {
    if (!v.measuring) return; for (const side of ["left", "right"] as const) seen[side].push(stick(p, side));
    if (v.measuring === "turn") { if (seen.left.length > 3600) finishTurn(v); return; }
    if (seen.left.length < REST) return;
    const judge = (at: Point[]): Drift => { const d = driftOf(at); return d !== null ? d : at.every(([x, y]) => x === 0 && y === 0) ? "zero" : "moved"; };
    v.drift = { left: judge(seen.left), right: judge(seen.right) }; v.measuring = null; draw();
  }
  function finishTurn(v: PadView) { v.round = { left: roundness(seen.left), right: roundness(seen.right) }; v.measuring = null; draw(); }

  // ---- DualSense: light, triggers and battery
  const send = async (r: OutReport) => { seq = (seq + 1) & 15; await sense!.sendReport(r.id, r.data); };
  async function findSense(v: PadView) {
    if (!hid || !isDualSense(v.controller)) return;
    const d = (await hid.getDevices().catch(() => [])).find((x) => isDualSense(x) && x.collections.some((c) => c.usagePage === 1 && c.usage === 5)); if (!d || view !== v) return;
    try {
      if (!d.opened) await d.open(); bluetooth = d.collections.some((c) => c.outputReports?.some((r) => r.reportId === 0x31));
      if (bluetooth) await d.receiveFeatureReport(0x05); // until then it sends a short report without the battery
      if (view !== v) return void d.close(); sense = d;
      const hear = (e: HIDInputReportEvent) => { const b = readDualSense(e.reportId, e.data), s = view?.sense; if (!b || !s || (s.battery?.percent === b.percent && s.battery.charging === b.charging)) return; s.battery = b; draw(); };
      d.addEventListener("inputreport", hear); deaf = () => d.removeEventListener("inputreport", hear);
      v.sense = { color: "#0050ff", feel: "off", battery: null, error: null }; draw();
    } catch (e) { log(`controller: ${(e as Error).message}`); if (view === v) { v.sense = { color: "#0050ff", feel: "off", battery: null, error: "Its light and triggers can't be reached. Another program may hold the controller." }; draw(); } }
  }
  function letGo() {
    const d = sense; deaf?.(); deaf = null; if (!d) return; const loose = dualSenseTrigger("both", "off", bluetooth, seq); sense = null;
    void d.sendReport(loose.id, loose.data).catch(() => {}).then(() => d.close()).catch(() => {});
  }

  function close() { if (loop !== null) frames.cancel(loop); loop = null; letGo(); view = null; shape = ""; }
  return {
    get controllers() { return controllers; }, get view() { return view; }, close,
    refresh(found: Controller[]) { if (JSON.stringify(found) === JSON.stringify(controllers)) return; controllers = found; draw(); },
    async open(id: string) {
      const c = controllers.find((x) => x.id === id); if (!c) return; close(); shape = "null"; seen = { left: [], right: [] };
      view = { controller: c, pad: null, measuring: null, drift: null, round: null, power: 100, sense: null }; draw(); loop = frames.request(tick); await findSense(view);
    },
    async click(action: string, d: DOMStringMap): Promise<boolean> {
      const v = view; if (!action.startsWith("pad-")) return false; if (!v) return true;
      switch (action) {
        case "pad-rest": seen = { left: [], right: [] }; v.measuring = "rest"; v.drift = null; draw(); break;
        case "pad-turn": if (v.measuring === "turn") finishTurn(v); else { seen = { left: [], right: [] }; v.measuring = "turn"; v.round = null; draw(); } break;
        case "pad-clear": for (const e of root.querySelectorAll("[data-was]")) e.removeAttribute("data-was"); break;
        case "pad-rumble": {
          const m = motor(current()); if (!m) { problem("Press a button on the controller first."); break; } const part = d.part as RumblePart, s = v.power / 100, trigger = part === "left" || part === "right";
          const force = trigger ? { leftTrigger: part === "left" ? s : 0, rightTrigger: part === "right" ? s : 0, strongMagnitude: 0, weakMagnitude: 0 } : { strongMagnitude: part === "weak" ? 0 : s, weakMagnitude: part === "strong" ? 0 : s };
          await m.playEffect(trigger ? "trigger-rumble" : "dual-rumble", { startDelay: 0, duration: RUMBLE_MS, ...force }).catch((e: Error) => { log(`controller: ${e.message}`); problem("The controller did not rumble."); });
        }
      }
      return true;
    },
    async change(edit: string, el: HTMLInputElement | HTMLSelectElement): Promise<boolean> {
      const v = view; if (!edit.startsWith("pad-")) return false; if (!v) return true;
      if (edit === "pad-power") { const n = Number(el.value || NaN); if (n >= 0 && n <= 100) { v.power = n; draw(); } else problem("Type a number from 0 to 100."); return true; }
      if (!sense || !v.sense) return true;
      try {
        if (edit === "pad-light" && /^#[0-9a-f]{6}$/i.test(el.value)) { await send(dualSenseLight(el.value, bluetooth, seq)); v.sense.color = el.value; }
        if (edit === "pad-feel") { const feel = el.value as TriggerFeel; await send(dualSenseTrigger("both", feel, bluetooth, seq)); v.sense.feel = feel; }
        draw();
      } catch (e) { log(`controller: ${(e as Error).message}`); problem("The controller did not take that. Is it still switched on?"); }
      return true;
    },
  };
}
export type PadScreen = ReturnType<typeof createPadScreen>;
