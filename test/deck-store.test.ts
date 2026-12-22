import { mkdtempSync, readFileSync, writeFileSync } from "node:fs"; import { tmpdir } from "node:os"; import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { createDeckStore } from "../electron/deck/store.ts";
import { decksIn } from "../electron/deck/hid.ts";
import { EMPTY_DECK, setKey } from "../src/gear/deck.ts";

const lock = { seal: (t: string) => Buffer.from(`sealed:${t}`).toString("base64"), open: (t: string) => { const s = Buffer.from(t, "base64").toString(); if (!s.startsWith("sealed:")) throw new Error("no"); return s.slice(7); } };
const file = () => join(mkdtempSync(join(tmpdir(), "deck-")), "decks.json");
describe("decks' settings on the disk", () => {
  const deck = setKey({ ...EMPTY_DECK, on: true }, 0, 1, { title: "a", color: "#112233", icon: null, picture: null, art: null, lit: null, action: { do: "mic" } });
  test("are there again after a restart", () => { const f = file(), s = createDeckStore(f, lock); expect(s.load("x")).toBeNull(); expect(s.anyOn()).toBe(false); s.save("x", deck); const again = createDeckStore(f, lock); expect(again.load("x")).toEqual(deck); expect(again.anyOn()).toBe(true); });
  test("OBS' password is never in the file as it is, and the page never gets it back", () => { const f = file(), s = createDeckStore(f, lock); expect(s.obs()).toEqual({ port: 4455, password: "" }); s.setObs({ port: 4460, password: "geheim" }); expect(readFileSync(f, "utf8")).not.toMatch(/geheim/); expect(createDeckStore(f, lock).obs()).toEqual({ port: 4460, password: "geheim" }); s.setObs({ port: 99999999 }); expect(s.obs()).toEqual({ port: 4460, password: "geheim" }); });
  test("where nothing can be sealed, the password works until the hub closes and is never written down", () => { const f = file(), s = createDeckStore(f, { seal: () => { throw new Error("not available"); }, open: lock.open }); s.setObs({ password: "geheim" }); expect(s.obs().password).toBe("geheim"); expect(readFileSync(f, "utf8")).not.toMatch(/geheim/); expect(createDeckStore(f, lock).obs().password).toBe(""); s.setObs({ password: "" }); expect(s.obs().password).toBe(""); });
  test("a damaged file, or a password from another computer, is no crash", () => { const f = file(); writeFileSync(f, "{oops"); expect(createDeckStore(f, lock).load("x")).toBeNull(); writeFileSync(f, JSON.stringify({ decks: { x: 5, __proto__: 1 }, obs: { port: "a", password: "AAAA" } })); const s = createDeckStore(f, lock); expect(s.load("x")).toEqual(EMPTY_DECK); expect(s.obs()).toEqual({ port: 4455, password: "" }); });
});
describe("which decks are plugged in", () => {
  const raw = (over: object) => ({ vendorId: 0x0fd9, productId: 0x0080, path: "p1", serialNumber: "AB1", interface: 0, usagePage: 0x0c, usage: 1, ...over });
  test("known models, one entry each, without the serial number", () => { const d = decksIn([raw({}), raw({ path: "p1b" }), raw({ path: "p2", serialNumber: "AB2" }), raw({ productId: 0x007d }), raw({ vendorId: 0x046d })]); expect(d.map((x) => x.path)).toEqual(["p1", "p2"]); expect(JSON.stringify(d)).not.toMatch(/AB1/); expect(d[0].id).toMatch(/^0080-[0-9a-f]{10}$/); });
  test("the same deck has the same id in another socket", () => { expect(decksIn([raw({ path: "z" })])[0].id).toBe(decksIn([raw({})])[0].id); });
});
