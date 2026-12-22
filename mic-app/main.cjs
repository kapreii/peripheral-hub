const { app, BrowserWindow, session } = require("electron"), { execFileSync } = require("node:child_process");
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), log = (...a) => { process.stdout.write(a.join(" ") + "\n"); };
app.commandLine.appendSwitch("enable-features", "NetworkServiceInProcess2"); if (process.env.OFF) app.commandLine.appendSwitch("disable-features", process.env.OFF);
app.whenReady().then(async () => {
  session.defaultSession.setPermissionCheckHandler(() => true); session.defaultSession.setPermissionRequestHandler((_w, _p, allow) => allow(true));
  for (const r of ["HKLM", "HKCU"]) for (const k of ["", "\\NonPackaged"]) execFileSync("reg", ["add", `${r}\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\microphone${k}`, "/v", "Value", "/t", "REG_SZ", "/d", "Allow", "/f"]);
  const w = new BrowserWindow({ show: false }); await w.loadFile("p.html"); const js = (c) => w.webContents.executeJavaScript(c);
  const list = (what) => log("==", what, "|", app.getAppMetrics().map((m) => m.serviceName || m.type).join(", ")); const end = () => { for (const m of app.getAppMetrics()) if (/audio\.mojom|video_capture/.test(m.serviceName ?? "")) process.kill(m.pid); };
  log("## OFF=" + (process.env.OFF ?? "")); list("start"); await js("navigator.mediaDevices.enumerateDevices().then(d=>d.length)"); await wait(1000); list("after enumerateDevices");
  end(); for (const s of [1, 4, 8]) { await wait(s * 1000); list(`ended, ${s} s more`); }
  log("mic", await js(`navigator.mediaDevices.getUserMedia({audio:true}).then(s=>{s.getTracks().forEach(t=>t.stop());return "ok"},e=>e.name+": "+e.message)`)); await wait(1000); list("after the microphone"); end(); await wait(5000); list("ended again"); app.exit(0);
});
