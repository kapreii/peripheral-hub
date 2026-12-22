// Draws what the hands are doing right now: keys sinking, the cut-open switch, the travel trace, the mouse.
// It only touches styles and a few numbers, once per screen refresh, and never the devices.
// When everything has come to rest it stops, and on a screen that shows neither keys nor mouse it never starts.
import { TRAVEL_MM } from "./analog.ts";
import type { LiveKeys } from "./live-keys.ts";
import { ReportRate } from "./pointer.ts";
import { keyByMatrix } from "../drivers/wooting/layout.ts";

const TRACE_MS = 4000;
const PARTS = [["left", 1], ["right", 2], ["middle", 4], ["back", 8], ["forward", 16]] as const;
const cssColor = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export class Painter {
  private keyEls = new Map<number, HTMLElement[]>();
  private shown = new Set<number>();
  private painted = -1;
  private trace: { t: number; mm: number; on: boolean }[] = [];
  private traceKey: number | null = null;
  private running = false;
  private colors: [string, string] | null = null;
  private rateEl: Element | null = null;
  private effectEl: HTMLElement | null = null;
  private effectTimer: ReturnType<typeof setTimeout> | undefined;
  private rateTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly rate = new ReportRate();
  private rateMax = 0;
  private clicks = 0;
  private lastDown = { button: -1, at: 0 };
  private bestGap: number | null = null;
  private buttons = 0;

  constructor(private readonly root: HTMLElement, private readonly live: LiveKeys, private readonly actuationOf: (matrix: number) => number) {}

  /** The page was redrawn: find its elements again and show the present state at once. */
  attach() {
    this.keyEls.clear();
    this.root.querySelectorAll<HTMLElement>("[data-live]").forEach((el) => {
      const m = Number(el.dataset.live);
      this.keyEls.set(m, [...(this.keyEls.get(m) ?? []), el]);
    });
    this.shown.clear();
    this.colors = null;
    this.rateEl = this.root.querySelector("[data-rate]");
    this.effectEl = this.root.querySelector<HTMLElement>('.kb:is([data-effect="wave"], [data-effect="cycle"], [data-effect="breath"])');
    this.stepEffect();
    this.painted = -1;
    this.paintButtons();
    this.paintNumbers();
    this.watchesKeys = this.keyEls.size > 0 || this.root.querySelector("[data-live-panel]") !== null;
    this.watchesPointer = this.root.querySelector("[data-part], [data-rate]") !== null;
    if (this.watchesKeys || this.watchesPointer) this.wake();
  }
  /** Does this screen show keys, or the mouse? The home screen shows neither, so there is nothing to follow. */
  watchesKeys = false;
  watchesPointer = false;
  /** Is the report rate on screen? Only then is every single report looked at. */
  get watchesReports() { return this.rateEl !== null; }

  /** Something changed: run until everything has come to rest. */
  wake() {
    if (this.running) return;
    this.running = true;
    requestAnimationFrame(this.frame);
  }

  private frame = (now: number) => {
    if (this.live.version !== this.painted) { this.painted = this.live.version; this.paintKeys(now); }
    const tracing = this.paintTrace(now);
    if (tracing) requestAnimationFrame(this.frame); else this.running = false;
  };

  // ---- keys

  private paintKeys(now: number) {
    // Real depth is shown as it comes in; only plain up-or-down key events get their movement drawn in.
    this.root.classList.toggle("digital", !this.live.analog);
    const down = new Map(this.live.keys());
    for (const m of this.shown) if (!down.has(m)) for (const el of this.keyEls.get(m) ?? []) { el.style.removeProperty("--d"); el.classList.remove("pressing", "actuated"); }
    for (const [m, k] of down) for (const el of this.keyEls.get(m) ?? []) {
      el.style.setProperty("--d", (k.mm / TRAVEL_MM).toFixed(3));
      el.classList.add("pressing");
      el.classList.toggle("actuated", k.actuated);
    }
    this.shown = new Set(down.keys());

    const panel = this.root.querySelector<HTMLElement>("[data-live-panel]"), m = this.live.last;
    if (!panel || m === null) return;
    const k = this.live.get(m), mm = k?.mm ?? 0;
    if (m !== this.traceKey) { this.traceKey = m; this.trace = []; }
    if (this.trace.length === 0) this.trace.push({ t: now - 1, mm: 0, on: false });
    this.trace.push({ t: now, mm, on: !!k?.actuated });
    panel.style.setProperty("--d", (mm / TRAVEL_MM).toFixed(3));
    panel.style.setProperty("--a", (this.actuationOf(m) / TRAVEL_MM).toFixed(3));
    panel.classList.toggle("actuated", !!k?.actuated);
    const set = (sel: string, text: string) => { const el = panel.querySelector(sel); if (el && el.textContent !== text) el.textContent = text; };
    set("[data-live-name]", keyByMatrix(m)?.label ?? "Key");
    set("[data-live-mm]", mm.toFixed(2));
    set("[data-live-state]", !k ? "Released." : k.actuated ? "Actuated: the computer sees this key as pressed." : `Moving. It actuates at ${this.actuationOf(m).toFixed(1)} mm.`);
    set("[data-live-source]", this.live.analog ? "" : "Your keyboard isn't sending travel depth, so keys only show as up or down.");
  }

  /** Four seconds of travel, newest on the right. True while something is still scrolling through. */
  private paintTrace(now: number): boolean {
    const canvas = this.root.querySelector<HTMLCanvasElement>("canvas[data-live-trace]");
    if (!canvas || this.traceKey === null || !this.trace.length) return false;
    while (this.trace.length > 1 && this.trace[1].t < now - TRACE_MS) this.trace.shift();
    const g = canvas.getContext("2d");
    if (!g) return false;
    const W = canvas.width, H = canvas.height, pad = 8, y = (mm: number) => pad + (mm / TRAVEL_MM) * (H - 2 * pad), x = (t: number) => W - ((now - t) / TRACE_MS) * W;
    g.clearRect(0, 0, W, H);
    const line = y(this.actuationOf(this.traceKey));
    const [amber, teal] = this.colors ??= [cssColor("--amber"), cssColor("--teal")];
    g.setLineDash([8, 7]); g.lineWidth = 2; g.strokeStyle = amber;
    g.beginPath(); g.moveTo(0, line); g.lineTo(W, line); g.stroke(); g.setLineDash([]);
    const points = [...this.trace, { ...this.trace[this.trace.length - 1], t: now }];
    g.lineWidth = 5; g.lineJoin = "round"; g.lineCap = "round";
    for (const on of [false, true]) { // one stroke per color, however many points there are
      g.strokeStyle = on ? amber : teal;
      g.beginPath();
      let drawing = false;
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i];
        if (b.on !== on) { drawing = false; continue; }
        if (!drawing) g.moveTo(x(a.t), y(a.mm));
        drawing = true;
        // The board sends nothing while a key rests, so a gap is a flat line and then a step.
        if (b.t - a.t > 60) g.lineTo(x(b.t - 8), y(a.mm));
        g.lineTo(x(b.t), y(b.mm));
      }
      g.stroke();
    }
    return this.live.get(this.traceKey) !== undefined || this.trace.some((p) => p.mm > 0) || this.trace[this.trace.length - 1].t > now - TRACE_MS;
  }

  /** While an actuation slider moves: the lines move with it before anything is saved. */
  previewActuation(mm: number, matrices: readonly number[] | null) {
    const a = Math.min(1, mm / TRAVEL_MM).toFixed(3);
    for (const [m, els] of this.keyEls) if (matrices === null || matrices.includes(m)) for (const el of els) el.style.setProperty("--a", a);
    this.root.querySelector<HTMLElement>("[data-live-panel]")?.style.setProperty("--a", a);
  }

  /**
   * The preview of a moving light effect: slow fades, so 12 steps a second look the same as 60 and cost a fraction.
   * The style sheet holds the animation still and shows the moment that --now names.
   */
  stepEffect = () => {
    clearTimeout(this.effectTimer);
    if (!this.effectEl || !document.hasFocus()) return;
    this.effectEl.style.setProperty("--now", `${-(performance.now() / 1000).toFixed(2)}s`);
    this.effectTimer = setTimeout(this.stepEffect, 83);
  };

  // ---- mouse

  pointer(e: PointerEvent) {
    if (e.pointerType && e.pointerType !== "mouse") return;
    if (e.buttons !== this.buttons) {
      const pressed = e.buttons & ~this.buttons;
      if (pressed) {
        this.clicks++;
        if (this.lastDown.button === pressed) this.bestGap = Math.min(this.bestGap ?? Infinity, e.timeStamp - this.lastDown.at);
        this.lastDown = { button: pressed, at: e.timeStamp };
      }
      this.buttons = e.buttons;
      this.paintButtons();
      this.paintNumbers();
    }
  }
  /** Raw movement, unlike pointermove not held back to the screen's refresh rate. */
  raw(e: PointerEvent) {
    if (!this.rateEl) return;
    const all = e.getCoalescedEvents?.() ?? [];
    for (const p of all.length ? all : [e]) this.rate.add(p.timeStamp);
    this.rateTimer ??= setTimeout(this.paintRate, 125);
  }
  wheel(e: WheelEvent) {
    this.root.querySelectorAll<HTMLElement>(".m-wheel").forEach((w) => {
      w.style.setProperty("--spin", String((Number(w.style.getPropertyValue("--spin") || 0) + Math.sign(e.deltaY) * 4) % 8));
      w.classList.add("rolled");
      clearTimeout(this.wheelTimer);
      this.wheelTimer = setTimeout(() => this.root.querySelectorAll(".rolled").forEach((r) => r.classList.remove("rolled")), 220);
    });
  }
  private wheelTimer: ReturnType<typeof setTimeout> | undefined;
  releaseButtons() { this.buttons = 0; this.paintButtons(); }

  private paintButtons() {
    for (const [part, bit] of PARTS) this.root.querySelectorAll(`[data-part="${part}"]`).forEach((el) => el.classList.toggle("down", (this.buttons & bit) !== 0));
  }
  private paintNumbers() {
    const set = (sel: string, text: string) => { const el = this.root.querySelector(sel); if (el) el.textContent = text; };
    set("[data-clicks]", String(this.clicks));
    set("[data-gap]", this.bestGap === null ? "–" : String(Math.round(this.bestGap)));
    set("[data-rate-max]", this.rateMax ? String(this.rateMax) : "–");
  }
  /** Eight times a second is as fast as a number can be read. Stops when the mouse rests. */
  private paintRate = () => {
    this.rateTimer = undefined;
    const el = this.rateEl, hz = el && this.rate.hz(performance.now());
    if (!el) return;
    const text = hz === null ? "–" : String(Math.round(hz / 10) * 10);
    if (el.textContent !== text) el.textContent = text;
    if (hz === null) return;
    if (hz > this.rateMax) { this.rateMax = Math.round(hz / 10) * 10; this.paintNumbers(); }
    this.rateTimer = setTimeout(this.paintRate, 125);
  };
  resetRate() { this.rateMax = 0; }
  resetTester() { this.rateMax = 0; this.clicks = 0; this.bestGap = null; }
}
