// @vitest-environment jsdom
import { expect, test } from "vitest";
import { soundScreen, type SoundView } from "../src/ui/sound-view.ts";
import { OFF } from "../src/sound/chain.ts";
import type { SoundDevice } from "../electron/sound/windows-sound.ts";

const mic = { id: "{0.0.1}.{m}", flow: "in", part: "Microphone", device: "Yeti <Stereo>", kind: "microphone", container: "{a}", usb: null, volume: 0.5, db: -6, minDb: -30, maxDb: 12, muted: false, channels: [0.5, 0.5], format: { rate: 48000, bits: 16, channels: 2, float: false }, isDefault: true, isDefaultForCalls: false, enhancements: null } as SoundDevice;
const base = (over: Partial<SoundView> = {}): SoundView => ({ gear: { id: "a", kind: "mic", brand: "Blue", name: "Yeti", usb: null, mics: [mic], outs: [] }, formats: {}, headset: null, listening: null, filters: { filters: OFF, mic: null, out: null, state: null }, cables: [], test: { state: "idle", left: 0, withFilters: true, error: null }, ...over });
const show = (v: SoundView) => { document.body.innerHTML = soundScreen(v); return document.body; };

test("without a virtual cable it says what is missing, where to get it, and still lets you try the filters", () => {
  const b = show(base()); expect(b.querySelector<HTMLAnchorElement>('a[href="https://vb-audio.com/Cable/"]')).not.toBeNull(); expect(b.querySelector<HTMLInputElement>('[data-edit="flt-master"]')!.disabled).toBe(true); expect(b.querySelector('[data-action="flt-test"]')).not.toBeNull();
});
test("the quality in use is always in the list, also before the device was asked", () => { expect([...show(base()).querySelectorAll('[data-edit="snd-format"] option')].map((o) => o.textContent)).toEqual(["16-bit, 48 kHz"]); });
test("says which of Windows' uses it has", () => { expect(show(base()).textContent).toContain("Windows uses it, except for calls."); expect(document.querySelector('[data-action="snd-calls"]')).not.toBeNull(); expect(document.querySelector('[data-action="snd-default"]')).toBeNull(); });
test("names from devices are escaped", () => { const b = show(base({ gear: { ...base().gear, kind: "pc" } })); expect(b.querySelector("stereo")).toBeNull(); });
test("a headset that is off, one that doesn't answer and one that is being read each say so", () => {
  expect(show(base({ headset: { state: "off" } })).textContent).toContain("switched off or out of reach"); expect(show(base({ headset: { state: "error", error: "No <answer>" } })).querySelector('[data-action="snd-headset"]')).not.toBeNull(); expect(show(base({ headset: { state: "reading" } })).textContent).toContain("Reading the headset");
});
test("a time the headset holds but the list doesn't know is shown, not changed", () => {
  const b = show(base({ headset: { state: "on", now: { on: true, battery: { percent: 5, charging: true }, muted: false, sidetone: true, offAfterMin: 45, voicePrompts: true, micAttached: false } } }));
  expect(b.querySelector<HTMLSelectElement>('[data-edit="hs-offAfterMin"]')!.value).toBe("45"); expect(b.textContent).toContain("not attached"); expect(b.querySelector(".battery")!.hasAttribute("data-charging")).toBe(true);
});

test("what the headset didn't tell is left out, and without its microphone it says why there is nothing to hear", () => {
  const now = { on: true as const, battery: { percent: 50, charging: false }, muted: null, sidetone: null, offAfterMin: null, voicePrompts: true, micAttached: null };
  const b = show(base({ headset: { state: "on", now } })); expect(["hs-muted", "hs-sidetone", "hs-offAfterMin", "hs-voicePrompts"].map((e) => b.querySelector(`[data-edit="${e}"]`) !== null)).toEqual([false, false, false, true]);
  const off = show(base({ headset: { state: "on", now: { ...now, muted: false, sidetone: true, micAttached: false } } })); expect(off.querySelector('[data-edit="hs-muted"]')).toBeNull(); expect(off.querySelector('[data-edit="hs-sidetone"]')).not.toBeNull(); expect(off.textContent).toMatch(/microphone is not attached/);
});
