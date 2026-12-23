import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { createNotice, createUpdater, isNewer, LATEST, readRelease, type UpdateView } from "../electron/updater.ts";

const file = new TextEncoder().encode("the installer"), sha = createHash("sha256").update(file).digest("hex");
const URL_ = "https://github.com/kapreii/peripheral-hub/releases/download/v1.2.0/Peripheral-Hub-Setup-1.2.0.exe";
const release = (over = {}, asset = {}) => ({ tag_name: "v1.2.0", draft: false, prerelease: false, body: "- faster", assets: [
  { name: "Peripheral-Hub-1.2.0-win.zip", browser_download_url: "x", size: 1, digest: "sha256:0" },
  { name: "Peripheral-Hub-Setup-1.2.0.exe", browser_download_url: URL_, size: file.length, digest: `sha256:${sha}`, ...asset }], ...over });

test("compares versions as numbers, not as text", () => {
  expect(isNewer("0.10.0", "0.9.1")).toBe(true); expect(isNewer("1.0.0", "0.99.99")).toBe(true);
  for (const same of ["0.9.1", "0.9.0", "0.8.12", "nonsense", ""]) expect(isNewer(same, "0.9.1"), same).toBe(false);
});
describe("reading a release", () => {
  test("takes the installer, not the zip", () => expect(readRelease(release())).toEqual({ version: "1.2.0", notes: "- faster", installer: { url: URL_, size: file.length, sha256: sha } }));
  test("trusts no other address, name or missing checksum", () => {
    for (const bad of [{ browser_download_url: "https://evil.example/Peripheral-Hub-Setup-1.2.0.exe" }, { browser_download_url: URL_.replace("kapreii", "someone") }, { digest: null }, { digest: "md5:1" }, { name: "Setup.exe" }, { browser_download_url: URL_.replace("download/", "download/../../../../x/") }])
      expect(readRelease(release({}, bad))?.installer, JSON.stringify(bad)).toBeNull();
    for (const junk of [null, 3, {}, { tag_name: 5 }, release({ draft: true }), release({ prerelease: true })]) expect(readRelease(junk)).toBeNull();
  });
});
describe("checking and installing", () => {
  const make = (over: Partial<Parameters<typeof createUpdater>[0]> = {}) => {
    const started: string[] = [], asked: string[] = [], dir = mkdtempSync(join(tmpdir(), "hub-up-"));
    const u = createUpdater({ current: "0.9.1", dir, getJson: async (url) => { asked.push(url); return { status: 200, body: release() }; },
      download: async (_url, onBytes) => { onBytes(file.subarray(0, 5)); onBytes(file.subarray(5)); }, start: async (path) => { started.push(path); }, ...over });
    return { u, started, asked, dir };
  };
  test("asks only the hub's own repository", async () => { const { u, asked } = make(); await u.check(); expect(asked).toEqual([LATEST]); expect(LATEST).toBe("https://api.github.com/repos/kapreii/peripheral-hub/releases/latest"); });
  test("says what is true", async () => {
    expect(await make().u.check()).toEqual({ state: "available", version: "1.2.0", notes: "- faster" });
    expect(await make({ current: "1.2.0" }).u.check()).toEqual({ state: "current" });
    expect(await make({ getJson: async () => ({ status: 404, body: {} }) }).u.check()).toEqual({ state: "current" });
    expect(await make({ getJson: async () => ({ status: 500, body: {} }) }).u.check()).toMatchObject({ state: "error", error: expect.stringMatching(/later/) });
    expect(await make({ getJson: async () => { throw new Error("ENOTFOUND"); } }).u.check()).toMatchObject({ state: "error", error: expect.stringMatching(/connection/i) });
    expect(await make({ getJson: async () => ({ status: 200, body: release({ assets: [] }) }) }).u.check()).toMatchObject({ state: "error", error: expect.stringMatching(/github\.com/) });
  });
  test("downloads, checks the file and starts exactly that file", async () => {
    const { u, started } = make(), seen: number[] = [];
    await u.check(); await u.install((p) => seen.push(p));
    expect(started).toHaveLength(1); expect(readFileSync(started[0])).toEqual(Buffer.from(file)); expect(seen.at(-1)).toBe(100);
  });
  test("a changed, cut off or oversized file is never started, and not kept", async () => {
    for (const bytes of [new TextEncoder().encode("the installeR"), file.subarray(0, 4), new Uint8Array(file.length + 9)]) {
      const { u, started, dir } = make({ download: async (_u, on) => on(bytes) });
      await u.check(); await expect(u.install(() => {})).rejects.toThrow(/damaged/); expect(started).toEqual([]); expect(readdirSync(dir)).toEqual([]);
    }
  });
  test("GitHub's limit for one internet connection is explained", async () => {
    for (const status of [403, 429]) expect(await make({ getJson: async () => ({ status, body: {} }) }).u.check()).toMatchObject({ state: "error", error: expect.stringMatching(/an hour/) });
  });
  test("a download that stands still ends, and can be started again", async () => {
    let calls = 0, stopped = false;
    const { u, started } = make({ stallMs: 40, download: async (_url, on, signal) => { if (++calls === 1) { signal?.addEventListener("abort", () => { stopped = true; }); on(file.subarray(0, 5)); await new Promise(() => {}); } on(file); } });
    await u.check(); await expect(u.install(() => {})).rejects.toThrow(/stopped arriving/); expect(stopped).toBe(true); expect(started).toEqual([]);
    await u.install(() => {}); expect(started).toHaveLength(1);
  });
  test("a slow download that keeps coming is left alone", async () => {
    const { u, started } = make({ stallMs: 40, download: async (_url, on) => { for (let i = 0; i < file.length; i++) { await new Promise((r) => setTimeout(r, 12)); await on(file.subarray(i, i + 1)); } } });
    await u.check(); await u.install(() => {}); expect(started).toHaveLength(1);
  });
  test("nothing is installed without a check first, or twice at once", async () => {
    const { u, started } = make(); await expect(u.install(() => {})).rejects.toThrow();
    await u.check(); await Promise.allSettled([u.install(() => {}), u.install(() => {})]); expect(started).toHaveLength(1);
  });
});

test("the downloaded installer is thrown away at the next start", async () => {
  const dir = mkdtempSync(join(tmpdir(), "hub-up-")); writeFileSync(join(dir, "Peripheral-Hub-Setup-1.2.0.exe"), "x");
  const u = createUpdater({ current: "1.2.0", dir, getJson: async () => ({ status: 200, body: null }), download: async () => {}, start: async () => {} });
  await u.tidy(); expect(existsSync(dir)).toBe(false);
  await u.tidy(); // nothing there: fine too
});

describe("the notice about a new version, for who switched it on", () => {
  const DAY = 86_400_000;
  function setup(over = {}) {
    let now = 10 * DAY, asked = 0, on = true, kept: { at: number; version: string } | null = null, answer: UpdateView = { state: "available", version: "1.2.0", notes: "" };
    const look = createNotice({ current: "1.0.0", now: () => now, isOn: () => on, get: () => kept, set: (v) => { kept = v; }, check: async () => { asked++; return answer; }, ...over });
    return { look, get asked() { return asked; }, later: (ms: number) => { now += ms; }, off: () => { on = false; }, says: (a: UpdateView) => { answer = a; } };
  }
  test("switched off, GitHub is never asked", async () => { const s = setup(); s.off(); expect(await s.look()).toBeNull(); expect(s.asked).toBe(0); });
  test("GitHub is asked once a day, however often the window is opened", async () => {
    const s = setup(); for (let i = 0; i < 5; i++) expect(await s.look()).toBe("1.2.0"); expect(s.asked).toBe(1); s.later(DAY + 1); s.says({ state: "available", version: "1.3.0", notes: "" }); expect(await s.look()).toBe("1.3.0"); expect(s.asked).toBe(2);
  });
  test("nothing newer, or no internet: silence", async () => { const s = setup(); s.says({ state: "current" }); expect(await s.look()).toBeNull(); s.later(2 * DAY); s.says({ state: "error", error: "offline" }); expect(await s.look()).toBeNull(); });
  test("after the update the notice is gone, also on the same day", async () => { expect(await setup({ current: "1.2.0" }).look()).toBeNull(); });
});
