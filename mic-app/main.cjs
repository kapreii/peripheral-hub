const { app, BrowserWindow, session, systemPreferences } = require("electron"), { execFileSync } = require("node:child_process");
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), log = (...a) => { process.stdout.write(a.join(" ") + "\n"); };
app.commandLine.appendSwitch("enable-features", "NetworkServiceInProcess2");
app.whenReady().then(async () => {
  session.defaultSession.setPermissionCheckHandler(() => true); session.defaultSession.setPermissionRequestHandler((_w, _p, allow) => allow(true));
  let w = new BrowserWindow({ show: false }); await w.loadFile("p.html");
  const ask = async (what) => log("==", what, "|", systemPreferences.getMediaAccessStatus("microphone"), "|", await w.webContents.executeJavaScript(`navigator.mediaDevices.getUserMedia({audio:true}).then(s=>{s.getTracks().forEach(t=>t.stop());return "ok"},e=>e.name+": "+e.message)`));
  const audio = () => app.getAppMetrics().filter((m) => /audio/i.test(m.serviceName ?? m.name ?? "")); const list = () => log("  processes", JSON.stringify(app.getAppMetrics().map((m) => [m.type, m.serviceName ?? ""])));
  await ask("before"); list();
  for (const r of ["HKLM", "HKCU"]) for (const k of ["", "\\NonPackaged"]) execFileSync("reg", ["add", `${r}\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\microphone${k}`, "/v", "Value", "/t", "REG_SZ", "/d", "Allow", "/f"]);
  await ask("allowed, at once"); for (let i = 1; i <= 3; i++) { await wait(5000); await ask(`allowed, after ${i * 5} s`); }
  const n = new BrowserWindow({ show: false }); await n.loadFile("p.html"); w = n; await ask("a new page"); list();
  for (const m of audio()) { log("  ending", m.pid); process.kill(m.pid); } await wait(1500); await ask("audio process ended"); await wait(2000); await ask("and again"); list();
  app.exit(0);
});
