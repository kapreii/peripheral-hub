// Not part of the hub: how long a cold start takes with each kind of compression. node scripts/measure.mjs <setup.exe>
import { execFileSync, spawn } from "node:child_process";
import { join, resolve } from "node:path";
import puppeteer from "puppeteer-core";
const dir = join(process.env.LOCALAPPDATA, "Programs", "peripheral-hub"), exe = join(dir, "Peripheral Hub.exe"), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ps = (c) => execFileSync("powershell", ["-NoProfile", "-Command", c], { encoding: "utf8", maxBuffer: 1e8 }).trim();
const kill = async () => { ps(`Get-Process -Name 'Peripheral Hub' -ErrorAction SilentlyContinue | Stop-Process -Force; exit 0`); await wait(1500); };
// Empties Windows' file cache, as after a reboot.
const purge = () => ps(`Add-Type -Name N -Namespace W -MemberDefinition '[DllImport("ntdll.dll")] public static extern int RtlAdjustPrivilege(int p, bool e, bool t, out bool o); [DllImport("ntdll.dll")] public static extern int NtSetSystemInformation(int c, ref int v, int l);'; $o=$false; $a=[W.N]::RtlAdjustPrivilege(13,$true,$false,[ref]$o); $r=@(); foreach ($c in 2,3,4) { $v=$c; $r += [W.N]::NtSetSystemInformation(80,[ref]$v,4) }; "$a / $r"`);
const t0 = Date.now(); execFileSync(resolve(process.argv[2]), ["/S"], { timeout: 300_000 }); console.log("NOTE install with compression took", Date.now() - t0, "ms");
async function cold(name) {
  const all = [];
  for (let i = 0; i < 4; i++) {
    await kill(); const said = purge(); if (!i) console.log("NOTE purge:", said); await wait(1500);
    const t = Date.now(); spawn(exe, ["--remote-debugging-port=9333"], { detached: true, stdio: "ignore" }).unref(); let ok = false;
    for (const end = Date.now() + 60_000; Date.now() < end && !ok; await wait(25)) try { const b = await puppeteer.connect({ browserURL: "http://127.0.0.1:9333", defaultViewport: null }); const p = (await b.pages()).find((x) => x.url().startsWith("file:")); ok = !!p && (await p.$eval(".brand", (e) => !!e.textContent).catch(() => false)); if (ok) all.push(Date.now() - t); await b.disconnect(); } catch { /* not yet */ }
    await wait(2000);
  }
  console.log(`NOTE cold start, ${name}: ${all.join(", ")} ms`); await kill();
}
const compact = (...how) => { const t = Date.now(); try { execFileSync("compact", [...how, `/s:${dir}`, "/a", "/i", "/f", "/q"]); } catch (e) { console.log("NOTE failed", String(e.stdout ?? e).slice(0, 200)); } return Date.now() - t; };
await cold("LZX"); compact("/u", "/exe:lzx"); await cold("not compressed");
console.log("NOTE XPRESS16K takes", compact("/c", "/exe:XPRESS16K")); await cold("XPRESS16K");
compact("/u", "/exe:XPRESS16K"); await cold("not compressed, again"); compact("/c", "/exe:lzx"); await cold("LZX, again");
