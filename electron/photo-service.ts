import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { findPhoto, photoHostAllowed, type FoundPhoto, type PhotoRequest } from "../src/core/photos.ts";

export interface PhotoQuery extends PhotoRequest { color?: string }
export interface Photo { src: string; site: string; colors: string[]; color: string | null; /** Your own picture. */ own: boolean }
/** `url` is where the answer really came from, after redirects. */
export type Fetch = (url: string) => Promise<{ url: string; bytes: Uint8Array }>;

const MAX_BYTES = 8_000_000;
const FRESH_MS = 30 * 86_400_000;
/** Width of the copies that are asked for: enough for a keyboard across a 4K screen. */
const WIDTH = 2560;

/** Goes by the file's first bytes, never by what a server calls it. SVG is left out: it can carry scripts. */
export function imageType(b: Uint8Array): "image/png" | "image/jpeg" | "image/webp" | null {
  const text = (from: number, to: number) => String.fromCharCode(...b.slice(from, to));
  if (b[0] === 0x89 && text(1, 4) === "PNG") return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "image/webp";
  return null;
}
const asData = (b: Uint8Array) => `data:${imageType(b)};base64,${Buffer.from(b).toString("base64")}`;
const text = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;
const valid = (q: PhotoQuery | null): q is PhotoQuery => !!q && (q.kind === "keyboard" || q.kind === "mouse") && text(q.brand, 80) && text(q.name, 160) && q.name !== "";

const OWN = /^own-[0-9a-f]{32}$/;
/** A picture the page or a backup hands over; null when it is none. */
function pictureBytes(data: unknown): Uint8Array | null {
  const base64 = typeof data === "string" && data.length < MAX_BYTES * 1.4 ? data.match(/^data:image\/(?:png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/)?.[1] : null;
  const bytes = base64 ? new Uint8Array(Buffer.from(base64, "base64")) : null;
  return bytes && imageType(bytes) ? bytes : null;
}

/** Photos live in one folder, under names made from a hash: nothing a device calls itself becomes a path. */
export function createPhotoService(dir: string, fetch: Fetch, now: () => number = Date.now) {
  const file = (prefix: string, ...of: string[]) => join(dir, `${prefix}-${createHash("sha256").update(of.join("\n")).digest("hex").slice(0, 32)}`);
  const key = (q: PhotoRequest) => [q.kind, q.brand.toLowerCase(), q.name.toLowerCase()];
  const read = (path: string) => readFile(path).then((b) => (imageType(b) ? b : null), () => null);
  const save = async (path: string, data: Uint8Array | string) => { await mkdir(dir, { recursive: true }); await writeFile(path, data); };

  async function details(q: PhotoRequest): Promise<FoundPhoto | null> {
    const path = `${file("info", ...key(q))}.json`;
    const kept = await readFile(path, "utf8").then((t) => JSON.parse(t) as { at: number; found: FoundPhoto }, () => null);
    if (kept && now() - kept.at < FRESH_MS) return kept.found;
    try {
      const found = await findPhoto(q, async (url) => new TextDecoder().decode((await fetch(url)).bytes));
      if (found) { await save(path, JSON.stringify({ at: now(), found })); return found; }
    } catch { /* offline, or the page moved */ }
    return kept?.found ?? null;
  }

  async function picture(url: string): Promise<Uint8Array | null> {
    const path = file("photo", url, `${WIDTH}`), kept = await read(path);
    if (kept) return kept;
    try {
      // Shopify makes a smaller copy on request; without one, some originals are 5000 px wide.
      const small = new URL(url);
      if (small.hostname === "cdn.shopify.com") small.searchParams.set("width", `${WIDTH}`);
      const got = await fetch(small.href);
      if (!photoHostAllowed(got.url) || got.bytes.length > MAX_BYTES || !imageType(got.bytes)) return null;
      await save(path, got.bytes);
      await rm(file("photo", url), { force: true }); // the smaller copy from before 0.11
      return got.bytes;
    } catch { return read(file("photo", url)); }
  }

  return {
    async get(q: PhotoQuery): Promise<Photo | null> {
      if (!valid(q)) return null;
      const own = await read(file("own", ...key(q)));
      if (own) return { src: asData(own), site: "", colors: [], color: null, own: true };
      const found = await details(q);
      if (!found) return null;
      const color = found.colors.find((c) => c.name === q.color) ?? found.colors.find((c) => c.url === found.url) ?? null;
      const bytes = await picture(color?.url ?? found.url);
      return bytes && { src: asData(bytes), site: found.site, colors: found.colors.map((c) => c.name), color: color?.name ?? null, own: false };
    },
    // ---- the user's own pictures, for the backup of everything
    isOwn: (name: string, data: unknown): boolean => OWN.test(name) && pictureBytes(data) !== null,
    async everything(): Promise<Record<string, string>> {
      const out: Record<string, string> = {};
      for (const name of (await readdir(dir).catch(() => [])).filter((n) => OWN.test(n))) { const b = await read(join(dir, name)); if (b) out[name] = asData(b); }
      return out;
    },
    async take(all: Record<string, string>) { for (const [name, data] of Object.entries(all)) { const b = OWN.test(name) ? pictureBytes(data) : null; if (b) await save(join(dir, name), b); } },
    /** Keeps the user's own picture for a device, or forgets it. */
    async setOwn(q: PhotoRequest, data: string | null): Promise<boolean> {
      if (!valid(q)) return false;
      const path = file("own", ...key(q));
      if (data === null) { await rm(path, { force: true }); return true; }
      const bytes = pictureBytes(data);
      if (!bytes) return false;
      await save(path, bytes);
      return true;
    },
  };
}
export type PhotoService = ReturnType<typeof createPhotoService>;
