import { describe, expect, test } from "vitest";
import { findPhoto, photoHostAllowed } from "../src/core/photos.ts";

const CDN = "https://cdn.shopify.com/s/files/1/1/files/";
const product = (title: string, handle: string, image: string) => ({ title, handle, image });
const shop = (...products: object[]) => JSON.stringify({ resources: { results: { products } } });
const web = (pages: Record<string, string>) => {
  const asked: string[] = [];
  return { asked, get: async (url: string) => { asked.push(url); const hit = Object.entries(pages).find(([k]) => url.includes(k)); if (!hit) throw new Error("404"); return hit[1]; } };
};
const lycan = { options: [{ name: "Color" }], variants: [
  { title: "Black", option1: "Black", featured_image: { src: `${CDN}black.png?v=1` } }, { title: "White", option1: "White", featured_image: { src: `${CDN}white.png?v=1` } },
  { title: "White / again", option1: "White", featured_image: { src: `${CDN}white.png?v=1` } }, { title: "Mystery", option1: "Mystery", featured_image: null }] };

describe("finding the photo of a device on its maker's website", () => {
  test("Wooting 60HE: the flat ANSI photo on its product page, whose keys the hub can move", async () => {
    const w = web({ "wooting.io/wooting-60he": `<meta property="og:image" content="https://wooting-website.ams3.cdn.digitaloceanspaces.com/a/60HE_OG.webp"/>{"x":"https:\\/\\/wooting-website.ams3.cdn.digitaloceanspaces.com\\/products\\/60HE\\/60he-prebuilt-ANSI.webp"}` });
    expect(await findPhoto({ kind: "keyboard", brand: "Wooting", name: "Wooting 60HE (ARM)" }, w.get)).toEqual({
      url: "https://wooting-website.ams3.cdn.digitaloceanspaces.com/products/60HE/60he-prebuilt-ANSI.webp", site: "wooting.io", colors: [] });
  });
  test("when that photo is gone, the page's own preview picture is used, without live keys", async () => {
    const w = web({ "wooting.io/wooting-60he": `<meta content="https://wooting-website.ams3.cdn.digitaloceanspaces.com/a/60HE_OG.webp" property="og:image">` });
    expect(await findPhoto({ kind: "keyboard", brand: "Wooting", name: "Wooting 60HE" }, w.get)).toMatchObject({ url: expect.stringContaining("60HE_OG") });
  });
  test("each Wooting goes to its own page", async () => {
    for (const [name, page] of [["Wooting 60HE v2 (ARM)", "wooting-60he-v2"], ["Wooting 80HE", "wooting-80he"], ["Wooting Two HE (ARM)", "wooting-two-he"]]) {
      const w = web({}); await findPhoto({ kind: "keyboard", brand: "Wooting", name }, w.get).catch(() => {});
      expect(w.asked).toEqual([`https://wooting.io/${page}`]);
    }
  });
  test("a shop product with its colors, each once", async () => {
    const w = web({ "suggest.json": shop(product("G-Wolves LYCAN 8K Wireless Gaming Mouse ~28.8g", "lycan-8k", `${CDN}black.png?v=1`)), "/products/lycan-8k.js": JSON.stringify(lycan) });
    expect(await findPhoto({ kind: "mouse", brand: "G-Wolves", name: "G-Wolves Lycan 8K" }, w.get)).toEqual({
      url: `${CDN}black.png?v=1`, site: "shop.g-wolves.com", colors: [{ name: "Black", url: `${CDN}black.png?v=1` }, { name: "White", url: `${CDN}white.png?v=1` }] });
    expect(w.asked[0]).toBe("https://shop.g-wolves.com/search/suggest.json?q=lycan%208k&resources[type]=product&resources[limit]=8");
  });
  test("accessories and look-alikes are not the device", async () => {
    const find = (name: string, ...p: object[]) => findPhoto({ kind: "mouse", brand: "LAMZU", name }, web({ "suggest.json": shop(...p), ".js": "{}" }).get);
    expect(await find("Atlantis Mini", product("LAMZU Atlantis MINI Mouse Grip", "g", `${CDN}g.jpg`), product("LAMZU ATLANTIS MINI V2", "a", `${CDN}a.png`))).toMatchObject({ url: `${CDN}a.png` });
    expect(await find("Maya X", product("LAMZU Atlantis", "a", `${CDN}a.png`))).toBeNull();
    expect(await find("X2", product("LAMZU X3", "a", `${CDN}a.png`))).toBeNull();
  });
  test("the closest title wins, not simply the first", async () => {
    const w = web({ "suggest.json": shop(product("Keychron Q1 HE 8K Magnetic Switch Keyboard", "b", `${CDN}b.jpg`), product("Keychron Q1 HE", "a", `${CDN}a.jpg`)), ".js": "{}" });
    expect(await findPhoto({ kind: "keyboard", brand: "Keychron", name: "Q1 HE" }, w.get)).toMatchObject({ url: `${CDN}a.jpg`, colors: [] });
  });
  test("Razer: the preview picture of the product page", async () => {
    const w = web({ "razer.com/gaming-mice/razer-deathadder-v3-pro": `<meta property="og:image" content="//assets2.razerzone.com/x/og.jpg">` });
    expect(await findPhoto({ kind: "mouse", brand: "Razer", name: "DeathAdder V3 Pro" }, w.get)).toMatchObject({ url: "https://assets2.razerzone.com/x/og.jpg", site: "www.razer.com" });
  });
  test("a maker the hub has no source for asks nobody", async () => {
    const w = web({}); expect(await findPhoto({ kind: "mouse", brand: "Acme", name: "Thing" }, w.get)).toBeNull();
    expect(await findPhoto({ kind: "mouse", brand: "Keychron", name: "mouse" }, w.get)).toBeNull(); // no model name to look for
    expect(w.asked).toEqual([]);
  });
  test("only the makers' picture hosts, only over https", () => {
    for (const ok of [`${CDN}a.png`, "https://wooting-website.ams3.cdn.digitaloceanspaces.com/a.webp", "https://assets2.razerzone.com/a.jpg"]) expect(photoHostAllowed(ok), ok).toBe(true);
    for (const no of ["http://cdn.shopify.com/a.png", "https://evil.com/a.png", "https://cdn.shopify.com.evil.com/a.png", "file:///c:/a.png", "https://evilrazerzone.com/a.jpg", "nonsense"]) expect(photoHostAllowed(no), no).toBe(false);
  });
  test("a page pointing somewhere else yields no photo", async () => {
    const w = web({ "razer.com": `<meta property="og:image" content="https://evil.com/x.png">` });
    expect(await findPhoto({ kind: "mouse", brand: "Razer", name: "Viper" }, w.get)).toBeNull();
  });
});
