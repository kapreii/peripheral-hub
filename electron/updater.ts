// Updates from the hub's own GitHub releases. It only looks when you press the button, only takes the installer from
// this repository, and only starts it when its SHA-256 is the one GitHub lists for it.
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, open, rm } from "node:fs/promises";
import { join } from "node:path";

const REPO = "kapreii/peripheral-hub";
export const LATEST = `https://api.github.com/repos/${REPO}/releases/latest`;
export const PAGE = `https://github.com/${REPO}/releases`;
const MAX_BYTES = 400_000_000;

export interface Installer { url: string; size: number; sha256: string }
export interface Release { version: string; notes: string; installer: Installer | null }
export type UpdateView =
  | { state: "checking" } | { state: "current" }
  | { state: "available"; version: string; notes: string }
  | { state: "downloading"; version: string; percent: number }
  | { state: "error"; error: string };

const parts = (v: string) => /^\d+\.\d+\.\d+$/.test(v) ? v.split(".").map(Number) : null;
export function isNewer(version: string, than: string): boolean {
  const a = parts(version), b = parts(than);
  if (!a || !b) return false;
  const i = a.findIndex((n, k) => n !== b[k]);
  return i >= 0 && a[i] > b[i];
}

/** Takes from GitHub's answer only what the hub needs, and only if it is what it should be. */
export function readRelease(json: unknown): Release | null {
  const r = json as { tag_name?: unknown; body?: unknown; draft?: unknown; prerelease?: unknown; assets?: unknown } | null;
  const version = typeof r?.tag_name === "string" ? r.tag_name.replace(/^v/, "") : "";
  if (!r || !parts(version) || r.draft || r.prerelease) return null;
  const name = `Peripheral-Hub-Setup-${version}.exe`, url = `https://github.com/${REPO}/releases/download/v${version}/${name}`;
  const a = (Array.isArray(r.assets) ? r.assets : []).find((x) => x?.name === name && x.browser_download_url === url) as { size?: unknown; digest?: unknown } | undefined;
  const sha256 = typeof a?.digest === "string" ? /^sha256:([0-9a-f]{64})$/.exec(a.digest)?.[1] : undefined;
  const size = typeof a?.size === "number" && a.size > 0 && a.size < MAX_BYTES ? a.size : null;
  return { version, notes: typeof r.body === "string" ? r.body.slice(0, 4000) : "", installer: a && sha256 && size ? { url, size, sha256 } : null };
}

export interface UpdaterParts {
  current: string;
  /** Where the installer is kept until it runs. */
  dir: string;
  getJson(url: string): Promise<{ status: number; body: unknown }>;
  /** `signal`: nobody waits for it any more. */
  download(url: string, onBytes: (part: Uint8Array) => void | Promise<void>, signal?: AbortSignal): Promise<void>;
  /** A download that brings nothing for this long has broken off. */
  stallMs?: number;
  start(path: string): Promise<void>;
}
export function createUpdater({ current, dir, getJson, download, start, stallMs = 45_000 }: UpdaterParts) {
  let found: (Release & { installer: Installer }) | null = null, busy = false;
  return {
    async check(): Promise<UpdateView> {
      found = null;
      let answer: { status: number; body: unknown };
      try { answer = await getJson(LATEST); } catch { return { state: "error", error: "Could not reach GitHub. Check your internet connection and try again." }; }
      if (answer.status === 404) return { state: "current" }; // nothing released yet
      if (answer.status === 403 || answer.status === 429) return { state: "error", error: "GitHub answers only so many questions an hour from one internet connection. Try again in an hour." };
      if (answer.status !== 200) return { state: "error", error: `GitHub did not answer the question (${answer.status}). Try again later.` };
      const r = readRelease(answer.body);
      if (!r || !isNewer(r.version, current)) return { state: "current" };
      if (!r.installer) return { state: "error", error: `Version ${r.version} is out, but its installer isn't ready. Look at github.com/${REPO}/releases` };
      found = { ...r, installer: r.installer };
      return { state: "available", version: r.version, notes: r.notes };
    },
    /** Removes what an earlier update downloaded: over 100 MB that nothing needs any more. */
    async tidy(): Promise<void> {
      if (!busy) await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 1000 }).catch(() => {});
    },
    /** Resolves once the installer runs; the hub then has to close. */
    async install(progress: (percent: number) => void): Promise<void> {
      if (!found) throw new Error("Check for updates first.");
      if (busy) throw new Error("The update is already on its way.");
      busy = true;
      const { version, installer } = found, path = join(dir, `Peripheral-Hub-Setup-${version}.exe`);
      try {
        await mkdir(dir, { recursive: true });
        const out = await open(path, "w"), quit = new AbortController();
        let got = 0, shown = -1, written: Promise<unknown> = Promise.resolve(), watch: ReturnType<typeof setTimeout> | undefined, giveUp = (_: Error) => {};
        const stalled = new Promise<never>((_, no) => { giveUp = no; }), alive = () => { clearTimeout(watch); watch = setTimeout(() => giveUp(new Error("The download stopped arriving. Check your internet connection and try again.")), stallMs); };
        try {
          alive();
          await Promise.race([stalled, download(installer.url, async (bytes) => {
            got += bytes.length; alive();
            if (got > installer.size) throw new Error("too long");
            await (written = written.then(() => out.write(bytes))); // one piece after the other
            const percent = Math.floor((got / installer.size) * 100);
            if (percent !== shown) progress(shown = percent);
          }, quit.signal)]);
          await written;
        } catch (e) { quit.abort(); if (got <= installer.size) throw e; } finally { clearTimeout(watch); await written.catch(() => {}); await out.close(); }
        // Checked as it lies on the disk, since that is what will be started.
        const hash = createHash("sha256"); for await (const part of createReadStream(path)) hash.update(part as Buffer);
        if (got !== installer.size || hash.digest("hex") !== installer.sha256) throw new Error("The download arrived damaged, so it was not started. Try again.");
        await start(path);
      } catch (e) { busy = false; await rm(path, { force: true }); throw e; }
    },
  };
}

/** The version last seen on GitHub, and when it was looked. */
export interface Noticed { at: number; version: string }
interface NoticeParts { current: string; now?(): number; isOn(): boolean; get(): Noticed | null; set(n: Noticed): void; check(): Promise<UpdateView> }
/** The newest version if it is newer than this one, for who asked to be told. Looks at most once a day; any trouble stays silent. */
export function createNotice({ current, now = Date.now, isOn, get, set, check }: NoticeParts): () => Promise<string | null> {
  return async () => {
    if (!isOn()) return null;
    let seen = get();
    if (!seen || Math.abs(now() - seen.at) > 86_400_000) {
      const u = await check(); if (u.state === "error") return null;
      set(seen = { at: now(), version: u.state === "available" ? u.version : current });
    }
    return isNewer(seen.version, current) ? seen.version : null;
  };
}
