import { mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { createPhotoService, imageType } from "../electron/photo-service.ts";

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const CDN = "https://cdn.shopify.com/s/files/1/1/files/";
const page = JSON.stringify({ resources: { results: { products: [{ title: "Lycan 8K", handle: "l", image: `${CDN}black.png` }] } } });
const js = JSON.stringify({ options: [{ name: "Color" }], variants: [{ option1: "Black", featured_image: { src: `${CDN}black.png` } }, { option1: "Pink", featured_image: { src: `${CDN}pink.png` } }] });
const req = { kind: "mouse" as const, brand: "G-Wolves", name: "Lycan 8K" };
function setup(bytes: Uint8Array = PNG, finalUrl?: string) {
  const dir = mkdtempSync(join(tmpdir(), "photos-")), asked: string[] = []; let online = true, now = 0;
  const fetch = async (url: string) => { asked.push(url); if (!online) throw new Error("offline"); return url.includes(".js") ? { url, bytes: new TextEncoder().encode(url.includes("suggest") ? page : js) } : { url: finalUrl ?? url, bytes }; };
  return { dir, asked, service: () => createPhotoService(dir, fetch, () => now), offline: () => { online = false; }, later: (ms: number) => { now += ms; } };
}
const DAY = 86_400_000;

test("fetches once, then answers from disk, also after a restart and offline", async () => {
  const s = setup(), first = await s.service().get(req);
  expect(first).toMatchObject({ site: "shop.g-wolves.com", colors: ["Black", "Pink"], color: "Black", own: false, src: expect.stringMatching(/^data:image\/png;base64,/) });
  const n = s.asked.length; s.offline();
  expect(await s.service().get(req)).toEqual(first);
  expect(s.asked.length).toBe(n);
});
test("a chosen color gets its own photo; an unknown one falls back", async () => {
  const s = setup(), p = s.service(); await p.get(req);
  expect((await p.get({ ...req, color: "Pink" }))!.color).toBe("Pink");
  expect(s.asked.at(-1)).toContain("pink.png");
  expect((await p.get({ ...req, color: "<x>" }))!.color).toBe("Black");
});
test("looks again after 30 days, and keeps the old photo when that fails", async () => {
  const s = setup(); await s.service().get(req); const n = s.asked.length;
  s.later(31 * DAY); s.offline();
  expect(await s.service().get(req)).not.toBeNull();
  expect(s.asked.length).toBeGreaterThan(n);
});
test("refuses files that are not pictures, are too large, or were redirected elsewhere", async () => {
  expect(await setup(new TextEncoder().encode("<svg onload=alert(1)>")).service().get(req)).toBeNull();
  const big = new Uint8Array(9_000_000); big.set(PNG); expect(await setup(big).service().get(req)).toBeNull();
  expect(await setup(PNG, "https://evil.com/a.png").service().get(req)).toBeNull();
});
test("your own photo wins, and can be taken away again", async () => {
  const s = setup(), p = s.service(), own = "data:image/png;base64," + Buffer.from(PNG).toString("base64");
  expect(await p.setOwn(req, own)).toBe(true);
  expect(await p.get(req)).toMatchObject({ own: true, src: own, colors: [] });
  expect(s.asked).toEqual([]);
  await p.setOwn(req, null); expect((await p.get(req))!.own).toBe(false);
});
test("does not store anything that is not a picture, and names files itself", async () => {
  const s = setup(), p = s.service();
  expect(await p.setOwn(req, "data:image/png;base64," + Buffer.from("MZ not a picture").toString("base64"))).toBe(false);
  expect(await p.setOwn({ ...req, name: "../../evil" }, "data:image/png;base64," + Buffer.from(PNG).toString("base64"))).toBe(true);
  for (const f of readdirSync(s.dir)) expect(f).toMatch(/^[a-z]+-[0-9a-f]{32}(\.json)?$/);
});
test("nonsense from the page is answered with nothing", async () => {
  const p = setup().service();
  for (const bad of [null, {}, { kind: "x", brand: 1, name: {} }, { ...req, name: "a".repeat(500) }]) expect(await p.get(bad as never)).toBeNull();
});
test("recognises pictures by their first bytes", () => {
  expect([imageType(PNG), imageType(Uint8Array.from([0xff, 0xd8, 0xff, 1])), imageType(new TextEncoder().encode("RIFF1234WEBPxx")), imageType(new TextEncoder().encode("<svg"))]).toEqual(["image/png", "image/jpeg", "image/webp", null]);
});
