import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { DEFAULTS, merge, type AppSettings } from "../electron/app-settings.ts";
import { createBackup } from "../electron/backup.ts";
import { createDeckStore } from "../electron/deck/store.ts";
import { createPhotoService } from "../electron/photo-service.ts";
import { createProfileLibrary } from "../electron/profile-library.ts";
import { deckFrom, EMPTY_DECK } from "../src/gear/deck.ts";

const PNG = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]).toString("base64")}`, lock = { seal: (t: string) => `sealed:${t}`, open: (t: string) => t.slice(7) };
/** One computer with the hub on it. */
function pc() {
  const dir = mkdtempSync(join(tmpdir(), "hub-pc-")); let settings: AppSettings = structuredClone(DEFAULTS), clock = 1000;
  const library = createProfileLibrary(join(dir, "p.json"), () => ++clock), store = createDeckStore(join(dir, "d.json"), lock), photos = createPhotoService(join(dir, "photos"), async () => { throw new Error("offline"); });
  const backup = createBackup({ app: "1.2.3", now: () => 5, settings: () => settings, saveSettings: (c) => { settings = merge(settings, c); }, library, store, photos });
  return { library, store, photos, backup, get settings() { return settings; }, set: (c: unknown) => { settings = merge(settings, c); } };
}
const profile = (name: string) => ({ kind: "x", name, blocks: { base: "00" } }), mouse = { kind: "mouse" as const, brand: "G-Wolves", name: "Lycan 8K" };
async function used() {
  const a = pc(); a.set({ closeToTray: true, maximized: true, bounds: { x: 1, y: 2, width: 800, height: 700 }, look: { mat: "dusk", textSize: 130 }, camera: { name: "C920", values: { zoom: 2 } }, sound: { filters: { on: true }, mic: { part: "Microphone", device: "Yeti" }, out: null } });
  a.library.save(profile("main")); a.library.save(profile("FPS")); a.store.save("0080-a", deckFrom({ ...EMPTY_DECK, on: true, brightness: 33 })); a.store.setObs({ password: "geheim" }); await a.photos.setOwn(mouse, PNG); return a;
}

describe("everything in one file", () => {
  test("a new computer gets it all back", async () => {
    const a = await used(), b = pc(), text = await a.backup.collect(), found = b.backup.open(text);
    expect(found).toEqual({ at: 5, profiles: 2, decks: 1, cameras: 1, photos: 1 }); expect(b.library.list()).toEqual([]); // nothing before the yes
    await b.backup.apply();
    expect(b.library.list().map((p) => p.name).sort()).toEqual(["FPS", "main"]); expect(b.store.load("0080-a")?.brightness).toBe(33); expect((await b.photos.get({ ...mouse }))?.src).toBe(PNG);
    expect(b.settings).toMatchObject({ closeToTray: true, look: { mat: "dusk", textSize: 130 }, cameras: { C920: { zoom: 2 } } }); expect(b.settings.sound.mic?.device).toBe("Yeti");
  });
  test("where the window was stays behind, and OBS' password never gets into the file", async () => {
    const a = await used(), text = await a.backup.collect(); expect(text).not.toMatch(/geheim|sealed/); const b = pc(); b.backup.open(text); await b.backup.apply(); expect(b.settings.bounds).toBeNull(); expect(b.settings.maximized).toBe(false); expect(b.store.obs().password).toBe("");
  });
  test("what is there already is not lost: other profiles stay, and the newer of two wins", async () => {
    const a = await used(), text = await a.backup.collect(), old = a.library.list().find((p) => p.name === "FPS")!; a.library.save({ ...profile("FPS"), blocks: { base: "ff" } }, old.id); a.library.save(profile("later"));
    a.backup.open(text); await a.backup.apply(); expect(a.library.list().map((p) => p.name).sort()).toEqual(["FPS", "later", "main"]); expect(a.library.get(old.id)).toMatchObject({ blocks: { base: "ff" } });
  });
  test.each([["nothing", ""], ["another file", '{"kind":"something"}'], ["half of it", '{"kind":"peripheral-hub/backup","vers'], ["a later kind", '{"kind":"peripheral-hub/backup","version":9}']])("%s is refused, and nothing changes", async (_n, text) => {
    const b = pc(); expect(() => b.backup.open(text)).toThrow(/not a backup/); await expect(b.backup.apply()).rejects.toThrow(); expect(b.library.list()).toEqual([]);
  });
  test("a file someone tampered with can't put anything else in", async () => {
    const b = pc(), evil = { kind: "peripheral-hub/backup", version: 1, at: 1, settings: { look: "x", ground: "url(x)", sound: { filters: 3 } }, profiles: [{ id: 5 }, null], decks: { "0080-a": { on: true, pages: [{ name: "x", keys: { 0: { title: "x", action: { do: "open", target: "file:///c:/x\u0000" } } } }] }, __proto__: {} }, photos: { "../../evil": PNG, "own-00000000000000000000000000000000": "data:image/svg+xml;base64,AAAA" } };
    expect(b.backup.open(JSON.stringify(evil))).toMatchObject({ profiles: 0, photos: 0 }); await b.backup.apply(); expect(b.library.list()).toEqual([]); expect(b.settings.ground).toBe(DEFAULTS.ground); expect(b.store.load("0080-a")?.pages[0].keys[0]?.action).toEqual({ do: "none" });
  });
});
void readFileSync; void writeFileSync;
