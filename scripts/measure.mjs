// Not part of the hub: tries ways to make it smaller on a real Windows. node scripts/measure.mjs <setup.exe>
import { execFileSync, spawn } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import puppeteer from "puppeteer-core";
const dir = join(process.env.LOCALAPPDATA, "Programs", "peripheral-hub"), exe = join(dir, "Peripheral Hub.exe"), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ps = (c) => execFileSync("powershell", ["-NoProfile", "-Command", c], { encoding: "utf8", maxBuffer: 1e8 }).trim();
const files = (d) => existsSync(d) ? readdirSync(d, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name)) : [];
const mb = (d) => (files(d).reduce((n, f) => n + statSync(f).size, 0) / 1e6).toFixed(0);
const onDisk = (d) => ps(`Add-Type -Name F -Namespace W -MemberDefinition '[DllImport("kernel32.dll",CharSet=CharSet.Unicode)] public static extern uint GetCompressedFileSizeW(string n, out uint h);'; $s=0; Get-ChildItem -LiteralPath '${d}' -Recurse -File | ForEach-Object { $h=0; $l=[W.F]::GetCompressedFileSizeW($_.FullName,[ref]$h); $s += $l + $h*4294967296 }; [math]::Round($s/1e6)`);
const kill = async () => { try { ps(`Get-Process -Name 'Peripheral Hub' -ErrorAction SilentlyContinue | Stop-Process -Force`); } catch { } await wait(1500); };
execFileSync(resolve(process.argv[2]), ["/S"], { timeout: 180_000 });
console.log("installed MB:", mb(dir), "| leftovers MB:", mb(join(process.env.LOCALAPPDATA, "peripheral-hub-updater")));
async function run(name, flags) {
  await kill(); const t0 = Date.now(); spawn(exe, ["--remote-debugging-port=9333", ...flags], { detached: true, stdio: "ignore" }).unref();
  let ok = false, ms = 0;
  for (const end = Date.now() + 40_000; Date.now() < end && !ok; await wait(100)) try { const b = await puppeteer.connect({ browserURL: "http://127.0.0.1:9333", defaultViewport: null }); const p = (await b.pages()).find((x) => x.url().startsWith("file:")); ok = !!p && (await p.$eval("h1", (e) => !!e.textContent).catch(() => false)); ms = Date.now() - t0; await b.disconnect(); } catch { /* not yet */ }
  await wait(12_000);
  const m = ps(`$p = Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | Where-Object { $_.Name -like 'Peripheral Hub*' }; '{0} processes, {1:N0} MB private working set, {2:N0} MB private bytes: {3}' -f @($p).Count, (($p | Measure-Object WorkingSetPrivate -Sum).Sum/1MB), (($p | Measure-Object PrivateBytes -Sum).Sum/1MB), (($p | ForEach-Object { '{0:N0}' -f ($_.WorkingSetPrivate/1MB) }) -join ' + ')`);
  console.log(`${ok ? "ok  " : "DEAD"} ${name}: ${m}; window after ${ms} ms`);
}
await run("as it is (first start)", []); await run("as it is", []);
await run("network inside", ["--enable-features=NetworkServiceInProcess2"]);
await run("graphics inside", ["--in-process-gpu"]);
await run("both inside", ["--enable-features=NetworkServiceInProcess2", "--in-process-gpu"]);
await run("small js", ["--js-flags=--optimize-for-size --max-semi-space-size=1"]);
await run("lite js", ["--js-flags=--lite-mode"]);
await run("no spare features", ["--disable-features=SpareRendererForSitePerProcess,HardwareMediaKeyHandling,MediaSessionService,Translate,OptimizationHints,BackForwardCache"]);
await run("one raster thread", ["--num-raster-threads=1", "--renderer-process-limit=1"]);
await run("no gpu shader cache", ["--disable-gpu-shader-disk-cache"]);
await run("all quiet", ["--enable-features=NetworkServiceInProcess2", "--js-flags=--optimize-for-size --max-semi-space-size=1", "--num-raster-threads=1", "--disable-features=SpareRendererForSitePerProcess,HardwareMediaKeyHandling,MediaSessionService"]);
await kill();
console.log("on disk before MB:", onDisk(dir));
for (const how of ["XPRESS8K", "XPRESS16K", "LZX"]) {
  const t = Date.now(); let said = "";
  try { said = execFileSync("compact", ["/c", `/exe:${how}`, `/s:${dir}`, "/a", "/i", "/f", "/q"], { encoding: "utf8" }).trim().split("\n").at(-1); } catch (e) { said = "FAILED " + (e.stdout ?? e.message).slice(0, 200); }
  console.log(how, "took", Date.now() - t, "ms; on disk MB:", onDisk(dir), "|", said);
  await run(`${how}, first start`, []); await run(how, []); await kill();
}
console.log("data MB:", mb(join(process.env.APPDATA, "peripheral-hub"))); for (const f of files(join(process.env.APPDATA, "peripheral-hub")).map((f) => [statSync(f).size, f]).sort((a, b) => b[0] - a[0]).slice(0, 12)) console.log("  ", (f[0] / 1e6).toFixed(2), f[1]);
