// Installs the freshly built hub on a real Windows, uses it, updates it and removes it again. Run by GitHub for every
// change (.github/workflows/build.yml): node scripts/windows-check.mjs release/Peripheral-Hub-Setup-x.y.z.exe
import { execFileSync, spawn } from "node:child_process";
import { closeSync, existsSync, openSync, readFileSync, readdirSync, readSync, writeFileSync, writeSync } from "node:fs";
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
/** The hub's own page, not the hidden one the voice filters run in. */
const isHub = (url) => url.startsWith("file:") && !url.includes("engine.html");
let browser;
const page = () => until(async () => { browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${PORT}`, defaultViewport: null }); const p = (await browser.pages()).find((x) => isHub(x.url())); if (p) await p.waitForSelector("h1", { timeout: 8000 }); else await browser.disconnect(); return p; });

execFileSync(setup, ["/S"], { timeout: 180_000 });
check("installs without questions into the user's own folder", await until(() => existsSync(exe)), dir);
const info = JSON.parse(ps(`(Get-Item '${exe}').VersionInfo | Select-Object FileDescription, ProductName, ProductVersion, CompanyName | ConvertTo-Json`));
check("Windows calls it Peripheral Hub", info.FileDescription === "Peripheral Hub" && info.ProductName === "Peripheral Hub" && info.ProductVersion.startsWith(version), JSON.stringify(info));
const room = () => Number(ps(`Add-Type -Name F -Namespace W -MemberDefinition '[DllImport("kernel32.dll",CharSet=CharSet.Unicode)] public static extern uint GetCompressedFileSizeW(string n, out uint h);'; $s=0; Get-ChildItem -LiteralPath '${dir}' -Recurse -File | ForEach-Object { $h=0; $s += [W.F]::GetCompressedFileSizeW($_.FullName,[ref]$h) }; [math]::Round($s/1e6)`));
const mb = room(); check("takes less than 180 MB on the disk", mb > 50 && mb < 180, `${mb} MB`);
check("a shortcut in the start menu", existsSync(join(process.env.APPDATA, "Microsoft/Windows/Start Menu/Programs/Peripheral Hub.lnk")));

// The hub's program file must not be a way to run something else under the hub's name.
{ const out = (env, ...args) => { try { return execFileSync(exe, args, { env: { ...process.env, ...env }, encoding: "utf8", timeout: 8000, stdio: ["ignore", "pipe", "ignore"] }); } catch (e) { return String(e.stdout ?? ""); } };
  const said = out({ ELECTRON_RUN_AS_NODE: "1" }, "-e", "console.log('ran '+'something')"); check("its program file runs no other code", !said.includes("ran something"), said.trim().slice(0, 80));
  ps(`Get-Process -Name 'Peripheral Hub' -ErrorAction SilentlyContinue | Stop-Process -Force; exit 0`); await wait(1500);
  const asar = join(dir, "resources", "app.asar"), size = 16, fd = openSync(asar, "r+"), was = Buffer.alloc(size), at = readFileSync(asar).indexOf("requestSingleInstanceLock");
  readSync(fd, was, 0, size, at); writeSync(fd, Buffer.alloc(size, 0x20), 0, size, at); start(); await wait(8000);
  const opened = await fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json()).then((l) => l.some((t) => isHub(t.url)), () => false); check("a changed program is not started", at > 0 && !opened, `at ${at}`);
  ps(`Get-Process -Name 'Peripheral Hub' -ErrorAction SilentlyContinue | Stop-Process -Force; exit 0`); await wait(1500); writeSync(fd, was, 0, size, at); closeSync(fd); }

start(); let p = await page();
if (!p) { check("opens its window", false, `${running()} processes`); process.exit(1); }
const errors = []; p.on("pageerror", (e) => errors.push(e.message));
check("opens its window", (await p.$eval(".brand", (e) => e.textContent)) === "Peripheral Hub");
await wait(3000);
check("asks Windows for its devices", Array.isArray(await p.evaluate(() => window.hub.listDevices())), JSON.stringify(await p.evaluate(() => window.hub.listDevices().then((d) => d.length))));
const parts = running(); check("runs as 3 processes, not 4", parts === 3, `${parts}`); check("asks Windows for cameras", Array.isArray(await p.evaluate(() => window.hub.cameras.list())));
const use = ps(`$p = Get-Process -Name 'Peripheral Hub'; '{0} processes, {1:N0} MB' -f $p.Count, (($p | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB)`); console.log("NOTE", use);
const cpu = () => Number(ps(`(Get-Process -Name 'Peripheral Hub' | Measure-Object CPU -Sum).Sum`).replace(",", ".")); const c0 = cpu(); await wait(8000); console.log("NOTE processor while idle:", (((cpu() - c0) / 8) * 100).toFixed(1), "% of one core");
await p.screenshot({ path: "windows.png" }).catch(() => {});

// GitHub's screen is so narrow that the sidebar is a menu that has to be opened first.
const openSettings = async () => { if (!(await p.$eval('[data-action="settings"]', (e) => e.checkVisibility({ visibilityProperty: true })))) { await p.evaluate(() => [...document.querySelectorAll('.burger')].find((b) => b.checkVisibility({ visibilityProperty: true })).click()); await wait(600); } await p.click('[data-action="settings"]'); };
const flip = async (name) => { await p.click(`label:has([data-edit="${name}"])`); await wait(500); return p.$eval(`[data-edit="${name}"]`, (e) => e.checked); };
await openSettings(); await p.waitForSelector('[data-edit="openAtLogin"]');
const on = await flip("openAtLogin"), entry = startEntry();
check("Start with Windows adds its entry", on && entry.includes("Peripheral Hub.exe") && entry.includes("--startup"), entry.replace(/\s+/g, " ").trim());
await p.click('[data-action="update-check"]');
check("Check for updates gets an answer from GitHub", await until(() => p.$eval("[data-updates]", (e) => /newest version\.|Version [0-9.]+ is out|installer isn't ready|questions an hour/.test(e.textContent)), 25_000), await p.$eval("[data-updates]", (e) => e.textContent.replace(/\s+/g, " ").slice(0, 160)));
check("closing to the tray can be switched on", await flip("closeToTray"));

// The same message as the X of the window. A page that closes itself would skip what the hub does before it closes.
const pressX = () => ps(`(Get-Process -Name 'Peripheral Hub' | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1).CloseMainWindow()`);
const gone = () => until(async () => { const l = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); return !l.some((t) => isHub(t.url)); }, 10_000);
pressX(); check("closed: the page is gone, the hub stays in the tray", (await gone()) && running() > 0, `${running()} processes, ${ps(`'{0:N0} MB' -f ((Get-Process -Name 'Peripheral Hub' | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB)`)}`);
start(); p = await page(); check("starting it again brings the window back", !!p);

// Sound, with a virtual cable standing in for microphone and speakers (build.yml installs it).
{ const ends = await p.evaluate(() => window.hub.sound.list()), mic = ends.find((e) => e.flow === "in" && /cable/i.test(e.device)), out = ends.find((e) => e.flow === "out" && /cable/i.test(e.device) && !/16/.test(e.part));
  if (!mic || !out) check("sound: finds the virtual cable", false, `${JSON.stringify(ends.map((e) => [e.flow, e.part, e.device]))} ${await p.evaluate(() => window.hub.sound.trouble())}`);
  else {
    check("sound: finds microphones and outputs", true, `${mic.part}, ${out.part}`);
    const a = await p.evaluate((id) => window.hub.sound.change(id, { volume: 0.42 }), mic.id), at = a.devices.find((e) => e.id === mic.id); check("sound: changes a microphone's level", a.error === null && Math.abs(at.volume - 0.42) < 0.01, `${at.volume}`); await p.evaluate((id) => window.hub.sound.change(id, { volume: 1 }), mic.id);
    // The filtered voice goes back into the same cable, quieter each time around, so a short sound dies away by itself.
    await p.evaluate(() => { window.__m = []; window.hub.filters.onMeters((m) => window.__m.push(m)); });
    // GitHub's Windows starts with the privacy switch for microphones off. The hub has to say so; then it is switched on.
    const end = (e) => ({ part: e.part, device: e.device }), state = () => p.evaluate(() => window.hub.filters.get().then((f) => f.state)), n0 = running();
    await p.evaluate((mic, out) => window.hub.filters.get().then((f) => window.hub.filters.set({ filters: { ...f.filters, on: true, gain: -12, noise: { on: false } }, mic, out })), end(mic), end(out));
    if (process.env.CI) {
      const said = await until(async () => { const s = await state(); return s && s.state !== "starting" && s; }, 15_000);
      if (said?.state === "waiting") {
        check("sound: says it when Windows keeps programs off the microphone", /Privacy/.test(said.why), said.why);
        for (const root of ["HKLM", "HKCU"]) for (const key of ["microphone", "microphone\\NonPackaged"]) try { execFileSync("reg", ["add", `${root}\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\${key}`, "/v", "Value", "/t", "REG_SZ", "/d", "Allow", "/f"], { stdio: "ignore" }); } catch { console.log("NOTE could not switch on", root, key); }
      }
    }
    check("sound: the filters start", !!(await until(async () => (await state())?.state === "running", 25_000)), JSON.stringify(await state())); console.log("NOTE", ps(`$p = Get-Process -Name 'Peripheral Hub'; '{0} processes, {1:N0} MB with the filters on' -f $p.Count, (($p | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB)`));
    const peak = async (ms) => { await p.evaluate(() => { window.__m.length = 0; }); await wait(ms); return p.evaluate(() => [Math.max(-120, ...window.__m.map((m) => m.input)), Math.max(-120, ...window.__m.map((m) => m.output)), window.__m.length]); };
    const still = await peak(1500);
    // Another program's sound, as Windows sees it: a tone into the cable's other end.
    console.log("NOTE tone:", await p.evaluate(async (name) => { const o = (await navigator.mediaDevices.enumerateDevices()).find((d) => d.kind === "audiooutput" && d.label.startsWith(name) && !["default", "communications"].includes(d.deviceId)); if (!o) return "no output"; const c = new AudioContext({ sinkId: o.deviceId }), t = c.createOscillator(), g = c.createGain(); g.gain.value = 0.3; t.frequency.value = 600; t.connect(g).connect(c.destination); t.start(); t.stop(c.currentTime + 2.5); setTimeout(() => c.close(), 4000); await c.resume(); return `${o.label}, ${c.state}`; }, `${out.part} (${out.device})`).catch((e) => e.message)); const loud = await peak(3000);
    check("sound: a tone goes through the filters", loud[0] > -50 && loud[1] < loud[0] - 6 && loud[1] > loud[0] - 20 && loud[2] > 10, `quiet ${still.map((x) => x.toFixed(0))}, tone ${loud.map((x) => x.toFixed(0))}`);
    pressX(); await gone(); await wait(2500); const c1 = cpu(); await wait(5000); console.log("NOTE in the tray with the filters on:", running(), "processes,", (((cpu() - c1) / 5) * 100).toFixed(1), "% of one core"); check("sound: the filters go on in the tray", running() > 2, `${running()} processes`);
    start(); p = await page(); check("sound: and still run when the window is back", (await p.evaluate(() => window.hub.filters.get())).state?.state === "running");
    await p.evaluate(() => window.hub.filters.get().then((f) => window.hub.filters.set({ filters: { ...f.filters, on: false } }))); // Chromium keeps its sound and camera helpers from then on and starts them again when they are ended (measured).
    check("sound: switched off, their page is gone", !!(await until(() => running() <= n0 + 2, 15_000)), `${running()}, was ${n0} before`);
    check("sound: and it is there again when needed", (await p.evaluate(async () => { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); s.getTracks().forEach((t) => t.stop()); return "ok"; }).catch((e) => e.message)) === "ok");
  } }

// Everything chosen has to survive the worst moment: the program is killed right after a change.
const look = () => p.evaluate(() => { const h = document.documentElement, v = (n) => h.style.getPropertyValue(n); return [h.dataset.theme, v("--accent"), v("--glow-color"), v("--text-size"), h.hasAttribute("data-bold")].join(" "); });
const pick = async () => { await openSettings(); await p.waitForSelector('[data-theme="custom"]'); return p.evaluate(() => { const set = (s, v) => { const e = document.querySelector(s); if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new Event("change", { bubbles: true })); };
  document.querySelector('[data-theme="custom"]').click(); set('[data-edit="customAccent"]', "#33ddaa"); set('[data-edit="glowColor"]', "#ff8800"); set('input[type="range"][data-edit="textSize"]', "120"); set('[data-edit="bold"]', true); }); };
await pick(); await wait(400); const chosen = await look();
ps(`Get-Process -Name 'Peripheral Hub' | Stop-Process -Force`); await wait(1500); start(); p = await page(); await wait(500);
check("settings survive the program being killed", (await look()) === chosen && chosen.startsWith("custom #"), `${chosen} -> ${await look()}`);
const saves = JSON.stringify(await p.evaluate(() => window.hub.profiles.save({ kind: "x", name: "Main", blocks: {} }).then((l) => l.map((e) => e.name))));

// The page's process dies. Nothing may look into the hub meanwhile: a debugger that connects wakes a dead page by itself.
{ const own = () => ps(`@(Get-CimInstance Win32_Process -Filter "Name='Peripheral Hub.exe'" | Where-Object { $_.CommandLine -like '*--type=renderer*' } | ForEach-Object ProcessId) -join ','`);
  await browser.disconnect(); const was = own(); ps(`Stop-Process -Id ${was} -Force`); await wait(6000); const now = own(); check("a crashed page comes back by itself", was !== "" && now !== "" && now !== was, `process ${was} -> ${now || "none"}`);
  p = await page(); check("with everything as it was", await until(async () => (await look()) === chosen, 10_000), await look());
  const lines = JSON.stringify(await p.evaluate(() => window.hub.journal())); check("and the diagnostics say what happened", /page stopped/.test(lines), lines.slice(0, 200)); }
// Another program (a virus scanner, a backup) holds the settings file for a moment while the hub writes it.
{ const file = join(process.env.APPDATA, "peripheral-hub", "settings.json"), hold = spawn("powershell", ["-NoProfile", "-Command", `$f=[IO.File]::Open('${file}','Open','Read','Read'); Start-Sleep -Milliseconds 350; $f.Close()`], { stdio: "ignore" });
  const over = new Promise((r) => hold.on("exit", r)); let n = 0; while (hold.exitCode === null) { await p.evaluate((n) => window.hub.saveSettings({ look: { textSize: 100 + (n % 5) * 5 } }), n++).catch(() => {}); await wait(20); } await over;
  await p.evaluate(() => window.hub.saveSettings({ look: { textSize: 120 } })); await wait(300); check("settings are kept while another program holds the file", JSON.parse(readFileSync(file, "utf8")).look.textSize === 120, `${n} times`); await pick(); await wait(400); }
// Windows itself is asked to maximize the window (3) and to put it back (9).
{ const window_ = (does) => ps(`Add-Type -Name U -Namespace W -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n); [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);'; $h = (Get-Process -Name 'Peripheral Hub' | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1).MainWindowHandle; ${does}`);
  window_("[W.U]::ShowWindow($h, 3)"); await wait(800); const now = window_("[W.U]::IsZoomed($h)"); pressX(); await gone(); start(); p = await page(); await wait(500);
  const then = window_("[W.U]::IsZoomed($h)"); check("the window stays maximized", now === "True" && then === "True", `${now}, opened again: ${then}`); window_("[W.U]::ShowWindow($h, 9)"); await wait(500); }

// The installer runs over the open hub, the way the hub starts it for an update.
const before = ps(`(Get-Process -Name 'Peripheral Hub' | Sort-Object StartTime | Select-Object -First 1).Id`);
execFileSync(setup, ["--updated", "/S", "--force-run"], { timeout: 180_000 });
const after = await until(() => { const id = running() > 0 && ps(`(Get-Process -Name 'Peripheral Hub' | Sort-Object StartTime | Select-Object -First 1).Id`); return id && id !== before ? id : false; }, 60_000);
check("an update closes the open hub and opens the new one", !!after, `${before} -> ${after}`);
ps(`Get-Process -Name 'Peripheral Hub' | Stop-Process -Force`); await wait(1500); start(); p = await page(); await wait(500); // the one the installer opened can't be looked into
check("an update keeps theme, glow, text size and saved profiles", (await look()) === chosen && JSON.stringify(await p.evaluate(() => window.hub.profiles.list().then((l) => l.map((e) => e.name)))) === saves, `${await look()} ${saves}`);
const left = join(process.env.LOCALAPPDATA, "peripheral-hub-updater"); check("the installer leaves no copy of itself behind", !existsSync(join(left, "installer.exe")));
const mb2 = room(); check("an update is just as small", mb2 > 50 && mb2 < 180, `${mb2} MB`);
check("an update keeps Start with Windows and the settings", startEntry() !== "" && readFileSync(join(process.env.APPDATA, "peripheral-hub", "settings.json"), "utf8").includes('"closeToTray": true'));
ps(`Get-Process -Name 'Peripheral Hub' -ErrorAction SilentlyContinue | Stop-Process -Force; exit 0`); await wait(1500);

// Without the tray setting the X ends it.
start(); p = await page(); await openSettings(); await p.waitForSelector('[data-edit="closeToTray"]'); await flip("closeToTray");
pressX(); check("without the tray setting, closing ends the program", await until(() => running() === 0, 15_000), `${running()} processes`);
check("no errors on the page", errors.length === 0, errors.join(" | "));

execFileSync(join(dir, readdirSync(dir).find((f) => /^Uninstall/.test(f))), ["/S"], { timeout: 120_000 });
check("removing it takes the program and its start entry away", (await until(() => !existsSync(exe), 60_000)) && (await until(() => startEntry() === "", 10_000)));
process.exit(failed ? 1 : 0);
