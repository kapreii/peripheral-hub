// Installs the freshly built hub on a real Windows, uses it, updates it and removes it again. Run by GitHub for every
// change (.github/workflows/build.yml): node scripts/windows-check.mjs release/Peripheral-Hub-Setup-x.y.z.exe
import { execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import puppeteer from "puppeteer-core";

const setup = resolve(process.argv[2]), version = JSON.parse(readFileSync("package.json", "utf8")).version;
const dir = join(process.env.LOCALAPPDATA, "Programs", "peripheral-hub"), exe = join(dir, "Peripheral Hub.exe"), PORT = 9333;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, detail = "") => { console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail !== "" ? ` (${detail})` : ""}`); if (!ok) failed++; };
const ps = (command) => execFileSync("powershell", ["-NoProfile", "-Command", command], { encoding: "utf8" }).trim();
const running = () => Number(ps(`@(Get-Process -Name 'Peripheral Hub' -ErrorAction SilentlyContinue).Count`));
const until = async (test, ms = 30_000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(300)) { try { const v = await test(); if (v) return v; } catch { /* not yet */ } } return false; };
const startEntry = () => { try { return execFileSync("reg", ["query", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run", "/v", "io.kaprei.peripheralhub"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); } catch { return ""; } };
const start = (...args) => spawn(exe, [`--remote-debugging-port=${PORT}`, ...args], { detached: true, stdio: "ignore" }).unref();
let browser;
const page = () => until(async () => { browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${PORT}`, defaultViewport: null }); const p = (await browser.pages()).find((x) => x.url().startsWith("file:")); if (p) await p.waitForSelector("h1", { timeout: 8000 }); return p; });

execFileSync(setup, ["/S"], { timeout: 180_000 });
check("installs without questions into the user's own folder", await until(() => existsSync(exe)), dir);
const info = JSON.parse(ps(`(Get-Item '${exe}').VersionInfo | Select-Object FileDescription, ProductName, ProductVersion, CompanyName | ConvertTo-Json`));
check("Windows calls it Peripheral Hub", info.FileDescription === "Peripheral Hub" && info.ProductName === "Peripheral Hub" && info.ProductVersion.startsWith(version), JSON.stringify(info));
check("a shortcut in the start menu", existsSync(join(process.env.APPDATA, "Microsoft/Windows/Start Menu/Programs/Peripheral Hub.lnk")));

start(); let p = await page();
if (!p) { check("opens its window", false, `${running()} processes`); process.exit(1); }
const errors = []; p.on("pageerror", (e) => errors.push(e.message));
check("opens its window", (await p.$eval("h1", (e) => e.textContent)) === "Peripheral Hub");
await wait(3000);
check("asks Windows for its devices", Array.isArray(await p.evaluate(() => window.hub.listDevices())), JSON.stringify(await p.evaluate(() => window.hub.listDevices().then((d) => d.length))));
const use = ps(`$p = Get-Process -Name 'Peripheral Hub'; '{0} processes, {1:N0} MB' -f $p.Count, (($p | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB)`); console.log("NOTE", use);
const cpu = () => Number(ps(`(Get-Process -Name 'Peripheral Hub' | Measure-Object CPU -Sum).Sum`).replace(",", ".")); const c0 = cpu(); await wait(8000); console.log("NOTE processor while idle:", (((cpu() - c0) / 8) * 100).toFixed(1), "% of one core");
await p.screenshot({ path: "windows.png" }).catch(() => {});

const flip = async (name) => { await p.click(`label:has([data-edit="${name}"])`); await wait(500); return p.$eval(`[data-edit="${name}"]`, (e) => e.checked); };
await p.click('[data-action="settings"]'); await p.waitForSelector('[data-edit="openAtLogin"]');
const on = await flip("openAtLogin"), entry = startEntry();
check("Start with Windows adds its entry", on && entry.includes("Peripheral Hub.exe") && entry.includes("--startup"), entry.replace(/\s+/g, " ").trim());
await p.click('[data-action="update-check"]');
check("Check for updates gets an answer from GitHub", await until(() => p.$eval("[data-updates]", (e) => /newest version|is out|installer isn't ready/.test(e.textContent)), 25_000), await p.$eval("[data-updates]", (e) => e.textContent.replace(/\s+/g, " ").slice(0, 160)));
check("closing to the tray can be switched on", await flip("closeToTray"));

const gone = () => until(async () => { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); return !l.some((t) => t.url.startsWith("file:")); }, 10_000);
await p.evaluate(() => window.close()); check("closed: the page is gone, the hub stays in the tray", (await gone()) && running() > 0, `${running()} processes, ${ps(`'{0:N0} MB' -f ((Get-Process -Name 'Peripheral Hub' | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB)`)}`);
start(); p = await page(); check("starting it again brings the window back", !!p);

// The installer runs over the open hub, the way the hub starts it for an update.
const before = ps(`(Get-Process -Name 'Peripheral Hub' | Sort-Object StartTime | Select-Object -First 1).Id`);
execFileSync(setup, ["--updated", "/S", "--force-run"], { timeout: 180_000 });
const after = await until(() => { const id = running() > 0 && ps(`(Get-Process -Name 'Peripheral Hub' | Sort-Object StartTime | Select-Object -First 1).Id`); return id && id !== before ? id : false; }, 60_000);
check("an update closes the open hub and opens the new one", !!after, `${before} -> ${after}`);
check("an update keeps Start with Windows and the settings", startEntry() !== "" && readFileSync(join(process.env.APPDATA, "peripheral-hub", "settings.json"), "utf8").includes('"closeToTray": true'));
ps(`Get-Process -Name 'Peripheral Hub' -ErrorAction SilentlyContinue | Stop-Process -Force`); await wait(1500);

// Without the tray setting the X ends it.
start(); p = await page(); await p.click('[data-action="settings"]'); await p.waitForSelector('[data-edit="closeToTray"]'); await flip("closeToTray");
await p.evaluate(() => window.close()); check("without the tray setting, closing ends the program", await until(() => running() === 0, 15_000), `${running()} processes`);
check("no errors on the page", errors.length === 0, errors.join(" | "));

execFileSync(join(dir, readdirSync(dir).find((f) => /^Uninstall/.test(f))), ["/S"], { timeout: 120_000 });
check("removing it takes the program and its start entry away", (await until(() => !existsSync(exe), 60_000)) && (await until(() => startEntry() === "", 10_000)));
process.exit(failed ? 1 : 0);
