import { EventEmitter } from "node:events";
import { describe, expect, test } from "vitest";
import { createDeckService, type FoundDeck } from "../electron/deck/service.ts";
import { deckFrom, EMPTY_DECK, setKey, type Deck, type DeckAction } from "../src/gear/deck.ts";

const MK2: FoundDeck = { id: "a", vendorId: 0x0fd9, productId: 0x0080, path: "p" };
class FakeDeck extends EventEmitter {
  drawn: string[] = []; brightness = -1; closed = false; logo = 0; size: Record<number, number> = {};
  async setBrightness(n: number) { this.brightness = n; } async resetToLogo() { this.logo++; } async close() { this.closed = true; }
  async fillKeyBuffer(i: number, b: Uint8Array, o: { format: string }) { this.drawn.push(`${i}:${o.format}:${b[0]}`); this.size[i] = b.length; } async clearKey(i: number) { this.drawn.push(`${i}:clear`); } async clearPanel() { this.drawn.push("clear all"); }
  press(index: number) { this.emit("down", { type: "button", index }); this.emit("up", { type: "button", index }); }
  turn(index: number, amount: number) { this.emit("rotate", { type: "encoder", index }, amount); }
}
const key = (action: DeckAction, art = 1) => ({ title: "x", color: "#112233", icon: null, picture: null, art: `data:image/png;base64,${"A".repeat(art * 4)}`, lit: null, action });
function setup(over: { deck?: Deck; openError?: string; found?: FoundDeck[] } = {}) {
  let found = over.found ?? [MK2]; const kept: Record<string, Deck> = over.deck ? { a: over.deck } : {}, opened: FakeDeck[] = [], done: DeckAction[] = []; let changed = 0; const live = { mic: false, filters: false, record: false, stream: false };
  const s = createDeckService({ find: async () => found, open: async () => { if (over.openError) throw new Error(over.openError); const d = new FakeDeck(); opened.push(d); return d as never; }, load: (id) => kept[id] ?? null, save: (id, d) => { kept[id] = d; }, act: async (a) => { done.push(a); return a.do === "open" ? "That program is gone." : null; }, pixels: (art, w, h) => Uint8Array.from({ length: w * h * 4 }, () => art.length % 251), live: () => live, changed: () => { changed++; }, log: () => {} });
  return { s, kept, opened, done, live, unplug: () => { found = []; }, plug: () => { found = [MK2]; }, changes: () => changed, view: () => s.view()[0] };
}
const on = (d: Deck): Deck => ({ ...d, on: true });

describe("a Stream Deck", () => {
  test("is found with its shape, and not touched before it is switched on", async () => {
    const { s, opened, view } = setup(); await s.refresh(); expect(view()).toMatchObject({ id: "a", name: "Stream Deck MK.2", state: "off", page: 0 }); expect(view().keys).toHaveLength(15); expect(view().keys[7]).toMatchObject({ index: 7, row: 1, column: 2, size: { width: 72, height: 72 } }); expect(opened).toHaveLength(0);
  });
  test("switched on: brightness and the first page appear, empty keys are dark", async () => {
    const { s, opened, kept, view } = setup(); await s.refresh(); await s.set("a", on(setKey({ ...EMPTY_DECK, brightness: 40 }, 0, 2, key({ do: "mic" })))); expect(view().state).toBe("on"); expect(kept.a.on).toBe(true); expect(opened[0].brightness).toBe(40);
    expect(opened[0].drawn.filter((d) => d.startsWith("2:"))).toEqual([`2:bgra:${26 % 251}`]); expect(opened[0].drawn).toContain("0:clear"); expect(opened[0].size[2]).toBe(72 * 72 * 4);
  });
  test("one that was on comes back by itself when it is plugged in", async () => { const { s, opened, unplug, plug, view } = setup({ deck: on(EMPTY_DECK) }); await s.refresh(); expect(view().state).toBe("on"); unplug(); await s.refresh(); expect(s.view()).toEqual([]); expect(opened[0].closed).toBe(true); plug(); await s.refresh(); expect(opened).toHaveLength(2); expect(view().state).toBe("on"); });
  test("a key does what it is set to, once per press", async () => { const { s, opened, done } = setup({ deck: on(setKey(EMPTY_DECK, 0, 4, key({ do: "keys", keys: "Ctrl+M" }))) }); await s.refresh(); opened[0].press(4); opened[0].press(5); await s.idle(); expect(done).toEqual([{ do: "keys", keys: "Ctrl+M" }]); });
  test("pages change on the deck and in the hub, without anything else happening", async () => {
    const d = setKey({ ...EMPTY_DECK, pages: [{ name: "A", keys: {} }, { name: "B", keys: {} }] }, 0, 0, key({ do: "page", to: 1 })), { s, opened, done, view } = setup({ deck: on(setKey(d, 1, 3, key({ do: "mic" }, 7))) }); await s.refresh(); opened[0].drawn.length = 0; opened[0].press(0); await s.idle();
    expect(view().page).toBe(1); expect(done).toEqual([]); expect(opened[0].drawn).toContain("0:clear"); expect(opened[0].drawn.some((x) => x.startsWith("3:bgra"))).toBe(true); await s.show("a", 0); expect(view().page).toBe(0);
  });
  test("only what changed is drawn again", async () => { const { s, opened, view } = setup({ deck: on(setKey(EMPTY_DECK, 0, 0, key({ do: "mic" }))) }); await s.refresh(); opened[0].drawn.length = 0; await s.set("a", setKey(view().deck, 0, 1, key({ do: "filters" }, 3))); expect(opened[0].drawn.map((d) => d.split(":")[0])).toEqual(["1"]); });
  test("a key shows when what it switches is on", async () => { const { s, opened, live } = setup({ deck: on(setKey(EMPTY_DECK, 0, 0, { ...key({ do: "mic" }), lit: `data:image/png;base64,${"A".repeat(40)}` })) }); await s.refresh(); opened[0].drawn.length = 0; await s.lights(); expect(opened[0].drawn).toEqual([]); live.mic = true; await s.lights(); expect(opened[0].drawn).toEqual([`0:bgra:${62 % 251}`]); });
  test("deck brightness by a key is kept", async () => { const { s, opened, kept } = setup({ deck: on(setKey({ ...EMPTY_DECK, brightness: 95 }, 0, 0, key({ do: "brightness", by: 10 }))) }); await s.refresh(); opened[0].press(0); await s.idle(); expect(opened[0].brightness).toBe(100); expect(kept.a.brightness).toBe(100); });
  test("dials change the volume and mute it", async () => { const { s, opened, done } = setup({ deck: on(EMPTY_DECK), found: [{ ...MK2, productId: 0x0084 }] }); await s.refresh(); expect(s.view()[0]).toMatchObject({ dials: 4, name: "Stream Deck +" }); opened[0].turn(0, 2); opened[0].emit("down", { type: "encoder", index: 0 }); await s.idle(); expect(done).toEqual([{ do: "media", key: "louder" }, { do: "media", key: "louder" }, { do: "media", key: "mute" }]); });
  test("Elgato's program holds it: said, and tried again later", async () => { const { s, view } = setup({ deck: on(EMPTY_DECK), openError: "cannot open device" }); await s.refresh(); expect(view()).toMatchObject({ state: "busy" }); expect(view().error).toMatch(/Elgato/); });
  test("switched off: its logo comes back and it is let go", async () => { const { s, opened, view } = setup({ deck: on(EMPTY_DECK) }); await s.refresh(); await s.set("a", { ...view().deck, on: false }); expect([opened[0].logo, opened[0].closed, view().state]).toEqual([1, true, "off"]); });
  test("pulled out in the middle of drawing: no crash, and it is back at the next look", async () => { const { s, opened, view } = setup({ deck: on(EMPTY_DECK) }); await s.refresh(); opened[0].emit("error", new Error("gone")); await s.idle(); expect(view().state).toBe("busy"); await s.refresh(); expect(opened).toHaveLength(2); expect(view().state).toBe("on"); });
  test("trying a key from the hub does the same and tells what went wrong", async () => { const { s, done } = setup({ deck: deckFrom(setKey(EMPTY_DECK, 0, 0, key({ do: "open", target: "C:\\x.exe" }))) }); await s.refresh(); expect(await s.press("a", 0)).toBe("That program is gone."); expect(done).toHaveLength(1); expect(await s.press("a", 9)).toBeNull(); });
  test("the page can only set what a deck may hold", async () => { const { s, kept } = setup(); await s.refresh(); await s.set("a", { on: false, brightness: 5, pages: [{ name: "x", keys: { 0: { title: "t", action: { do: "format", target: "C:" } } } }], evil: 1 } as never); expect(kept.a.pages[0].keys[0].action).toEqual({ do: "none" }); expect(kept.a).not.toHaveProperty("evil"); await s.set("nope", EMPTY_DECK); expect(Object.keys(kept)).toEqual(["a"]); });
  test("closing the hub gives every deck its logo back", async () => { const { s, opened } = setup({ deck: on(EMPTY_DECK) }); await s.refresh(); await s.stop(); expect([opened[0].logo, opened[0].closed]).toEqual([1, true]); });
});
