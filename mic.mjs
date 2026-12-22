import { createRequire } from "node:module"; import { execFileSync } from "node:child_process";
const puppeteer = createRequire(process.cwd() + "/t/x.js")("puppeteer-core");
const ps = (c) => { try { return execFileSync("powershell", ["-NoProfile", "-Command", c], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim(); } catch (e) { return "ERR " + String(e.stderr ?? e).slice(0, 300); } };
async function ask(what) {
  const b = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", args: ["--use-fake-ui-for-media-stream", "--no-first-run"] }), p = await b.newPage(); await p.goto("https://example.com");
  const r = await p.evaluate(async () => { const out = []; for (const d of (await navigator.mediaDevices.enumerateDevices()).filter((x) => x.kind === "audioinput")) { try { const s = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: d.deviceId } } }); s.getTracks().forEach((t) => t.stop()); out.push(d.label + ": ok"); } catch (e) { out.push(d.label + ": " + e.name + ": " + e.message); } } return out; });
  await b.close(); console.log("==", what, JSON.stringify(r));
}
console.log(ps("(Get-CimInstance Win32_OperatingSystem).Caption; 'session ' + (Get-Process -Id $PID).SessionId; whoami; query session"));
const store = "Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\microphone";
const show = () => console.log(ps(`foreach ($r in 'HKLM:','HKCU:') { foreach ($k in '','\\NonPackaged') { $p = "$r\\${store}$k"; "$p = " + (Get-ItemProperty $p -ErrorAction SilentlyContinue).Value } }; 'policy ' + (Get-ItemProperty 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\AppPrivacy' -ErrorAction SilentlyContinue).LetAppsAccessMicrophone; Get-Service camsvc,Audiosrv | Out-String`));
show(); await ask("as it comes");
for (const r of ["HKLM", "HKCU"]) for (const k of ["", "\\NonPackaged"]) try { execFileSync("reg", ["add", `${r}\\${store}${k}`, "/v", "Value", "/t", "REG_SZ", "/d", "Allow", "/f"]); } catch (e) { console.log("no", r, k); }
show(); await ask("registry allows");
console.log(ps("Restart-Service camsvc -Force; Restart-Service Audiosrv -Force; Start-Sleep 3; 'restarted'")); await ask("services restarted");
console.log(ps("New-Item -Force 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\AppPrivacy' | Out-Null; Set-ItemProperty 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\AppPrivacy' LetAppsAccessMicrophone 1 -Type DWord; 'policy set'")); await ask("policy allows");
console.log(ps("Restart-Service camsvc -Force; Restart-Service Audiosrv -Force; Start-Sleep 3; 'restarted'")); await ask("policy and services restarted"); show();
