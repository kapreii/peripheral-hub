// After a release: installs a hub that thinks it is version 0.0.1, presses Check for updates and Install in it, and
// waits until the released version has replaced it. node scripts/update-check.mjs <old setup.exe> <released version>
import { execFileSync, spawn } from "node:child_process";
import { join, resolve } from "node:path";
import puppeteer from "puppeteer-core";

const [setup, version] = [resolve(process.argv[2]), process.argv[3]], exe = join(process.env.LOCALAPPDATA, "Programs", "peripheral-hub", "Peripheral Hub.exe");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ps = (command) => execFileSync("powershell", ["-NoProfile", "-Command", command], { encoding: "utf8" }).trim();
const until = async (test, ms) => { for (const end = Date.now() + ms; Date.now() < end; await wait(500)) { try { const v = await test(); if (v) return v; } catch { /* not yet */ } } return false; };
const installed = () => ps(`(Get-Item '${exe}').VersionInfo.ProductVersion`);
execFileSync(setup, ["/S"], { timeout: 180_000 });
console.log("before:", installed());
spawn(exe, ["--remote-debugging-port=9333"], { detached: true, stdio: "ignore" }).unref();
const page = await until(async () => { const b = await puppeteer.connect({ browserURL: "http://127.0.0.1:9333", defaultViewport: null }); const p = (await b.pages()).find((x) => x.url().startsWith("file:")); if (p) await p.waitForSelector("h1", { timeout: 8000 }); return p; }, 60_000);
await page.evaluate((s) => document.querySelector(s).click(), '[data-action="settings"]'); await wait(800);
// GitHub needs a moment until a new release is the latest one, and answers GitHub's own machines only so often an hour.
const offered = await until(async () => { await page.evaluate((s) => document.querySelector(s).click(), '[data-action="update-check"]'); await wait(4000); return page.$('[data-action="update-install"]') ?? (/questions an hour/.test(await page.$eval("[data-updates]", (e) => e.textContent)) && await wait(60_000)); }, 1_100_000);
console.log("offered:", (await page.$eval("[data-updates]", (e) => e.textContent)).replace(/\s+/g, " ").slice(0, 300));
if (!offered) process.exit(1);
await page.evaluate((s) => document.querySelector(s).click(), '[data-action="update-install"]');
const done = await until(() => installed().startsWith(version) && Number(ps(`@(Get-Process -Name 'Peripheral Hub' -ErrorAction SilentlyContinue).Count`)) > 0, 240_000);
console.log(done ? "PASS" : "FAIL", "after:", installed(), "| running:", ps(`@(Get-Process -Name 'Peripheral Hub' -ErrorAction SilentlyContinue).Count`));
process.exit(done ? 0 : 1);
