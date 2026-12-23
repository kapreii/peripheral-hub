import { expect, test, vi } from "vitest";
import { deckFrom, EMPTY_DECK } from "../src/gear/deck.ts";

const drawn: Record<number, string> = {}, heard: Record<string, (...a: unknown[]) => void> = {};
vi.mock("../electron/deck/hid.ts", () => ({
  findDecks: async () => [{ id: "a", vendorId: 0x0fd9, productId: 0x0080, path: "x" }],
  openDeck: async () => ({ on: (n: string, f: (...a: unknown[]) => void) => { heard[n] = f; }, setBrightness: async () => {}, fillKeyBuffer: async (i: number, b: Uint8Array) => { drawn[i] = new TextDecoder().decode(b); }, clearKey: async (i: number) => { drawn[i] = ""; }, resetToLogo: async () => {}, close: async () => {} }),
}));
const { createDecks } = await import("../electron/deck/host.ts");

test("the microphone key shows at once that the microphone is muted, not a moment later", async () => {
  const picture = (t: string) => `data:image/png;base64,${btoa(t).replace(/=+$/, "")}`, key = { title: "Mic", color: "#2a2d33", icon: "mic", picture: null, art: picture("open"), lit: picture("shut"), action: { do: "mic" as const } };
  const deck = deckFrom({ ...EMPTY_DECK, on: true, pages: [{ name: "1", keys: { 0: key } }] }), mic = { id: "m", flow: "in", isDefault: true, muted: false };
  const d = createDecks({
    store: { load: () => deck, save: () => {}, anyOn: () => true, obs: () => ({ port: 4455, password: "" }), setObs: () => {} } as never,
    sound: { list: async () => [{ ...mic }], change: async (_id: string, c: { muted: boolean }) => { mic.muted = c.muted; return { devices: [], error: null }; } } as never,
    pixels: (art) => new TextEncoder().encode(art), toJpeg: (b) => b, openPath: async () => "", openAddress: async () => {}, filtersOn: () => false, toggleFilters: () => null, play: async () => null, changed: () => {}, log: () => {},
  });
  await d.view(); expect(drawn[0]).toBe(picture("open"));
  await d.press("a", 0); expect(mic.muted).toBe(true); expect(drawn[0]).toBe(picture("shut"));
  await d.press("a", 0); expect(drawn[0]).toBe(picture("open")); await d.stop();
});
