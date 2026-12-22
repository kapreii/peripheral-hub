// Finds a device's product photo on its maker's own website. Runs in the desktop app, not in the page.
export interface PhotoRequest { kind: "keyboard" | "mouse"; brand: string; name: string }
export interface FoundPhoto {
  url: string;
  /** Website it comes from, shown under the photo. */
  site: string;
  colors: { name: string; url: string }[];
}
export type GetText = (url: string) => Promise<string>;

/** Makers whose shop answers Shopify's public product search. Each was checked by hand. */
const SHOPS: Record<string, string> = {
  "g-wolves": "shop.g-wolves.com", keychron: "www.keychron.com", lamzu: "lamzu.com", pulsar: "www.pulsar.gg",
  glorious: "www.gloriousgaming.com", wlmouse: "www.wlmouse.com",
};
const PHOTO_HOSTS = ["cdn.shopify.com", "wooting-website.ams3.cdn.digitaloceanspaces.com"];

export function photoHostAllowed(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && (PHOTO_HOSTS.includes(u.hostname) || u.hostname.endsWith(".razerzone.com"));
  } catch { return false; }
}

const words = (s: string) => s.toLowerCase().replace(/\([^)]*\)/g, " ").split(/[^a-z0-9.+]+/).filter(Boolean);
const NOISE = new Set(["wireless", "wired", "gaming", "mouse", "keyboard", "usb", "receiver", "dongle", "device", "the", "mechanical"]);
const ACCESSORY = /\b(grips?|skates?|feet|cable|keycaps?|case|sleeve|dongle|receiver|switch(es)? set|wrist|pad|mousepad|stickers?|module|parts?|kit|plate)\b/i;

/** The words that tell this model apart, without the maker's name. */
function model(r: PhotoRequest): string[] {
  const brand = new Set(words(r.brand));
  return words(r.name).filter((w) => !brand.has(w) && !NOISE.has(w));
}

const ogImage = (html: string, base: string): string | null => {
  const tag = html.match(/<meta[^>]+property=["']og:image["'][^>]*>/i)?.[0];
  const content = tag?.match(/content=["']([^"']+)["']/i)?.[1]?.replace(/&amp;/g, "&");
  try { return content ? new URL(content, base).href : null; } catch { return null; }
};

export async function findPhoto(r: PhotoRequest, get: GetText): Promise<FoundPhoto | null> {
  const wanted = model(r);
  if (!wanted.length) return null;
  const brand = r.brand.toLowerCase();
  const found = brand === "wooting" ? await fromWooting(wanted, get)
    : brand === "razer" ? await fromRazer(r.kind, wanted, get)
    : SHOPS[brand] ? await fromShop(SHOPS[brand], wanted, get) : null;
  return found && photoHostAllowed(found.url) ? { ...found, colors: found.colors.filter((c) => photoHostAllowed(c.url)) } : null;
}

async function fromWooting(wanted: string[], get: GetText): Promise<FoundPhoto | null> {
  const page = `https://wooting.io/wooting-${wanted.join("-").replace(/\+/g, "")}`;
  const html = await get(page);
  // The flat, evenly lit photo of the ANSI board. Its address sits in the page's data, with escaped slashes.
  const flat = /\/wooting-60he$/.test(page) && html.match(/https:(?:\\?\/){2}[^"'\s]+?60he-prebuilt-ANSI\.webp/)?.[0].replace(/\\/g, "");
  const url = flat || ogImage(html, page);
  return url ? { url, site: "wooting.io", colors: [] } : null;
}

async function fromRazer(kind: PhotoRequest["kind"], wanted: string[], get: GetText): Promise<FoundPhoto | null> {
  const page = `https://www.razer.com/gaming-${kind === "mouse" ? "mice" : "keyboards"}/razer-${wanted.join("-")}`;
  const url = ogImage(await get(page), page);
  return url ? { url, site: "www.razer.com", colors: [] } : null;
}

interface ShopProduct { title?: string; handle?: string; image?: string }
interface ShopDetails { options?: { name?: string }[]; variants?: { option1?: string; option2?: string; option3?: string; featured_image?: { src?: string } | null }[] }

async function fromShop(host: string, wanted: string[], get: GetText): Promise<FoundPhoto | null> {
  const list = JSON.parse(await get(`https://${host}/search/suggest.json?q=${encodeURIComponent(wanted.join(" "))}&resources[type]=product&resources[limit]=8`));
  const products = (list?.resources?.results?.products ?? []) as ShopProduct[];
  // Every word of the model has to be in the title; of those, the title that adds the least is the closest.
  const best = products
    .filter((p) => p.image && !ACCESSORY.test(p.title ?? ""))
    .map((p) => ({ p, title: words(p.title ?? "") }))
    .filter(({ title }) => wanted.every((w) => title.includes(w)))
    .sort((a, b) => a.title.length - b.title.length)[0]?.p;
  if (!best) return null;
  const colors: FoundPhoto["colors"] = [];
  try {
    const d = JSON.parse(await get(`https://${host}/products/${encodeURIComponent(best.handle ?? "")}.js`)) as ShopDetails;
    const n = d.options?.findIndex((o) => /colou?r/i.test(o.name ?? "")) ?? -1;
    if (n >= 0) for (const v of d.variants ?? []) {
      const name = [v.option1, v.option2, v.option3][n], url = v.featured_image?.src;
      if (name && url && !colors.some((c) => c.name === name)) colors.push({ name, url: new URL(url, `https://${host}`).href });
    }
  } catch { /* the photo itself is enough */ }
  return { url: new URL(best.image!, `https://${host}`).href, site: host, colors: colors.length > 1 ? colors : [] };
}
