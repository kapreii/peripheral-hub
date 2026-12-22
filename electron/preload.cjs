// The only bridge between the page and the app: a firmware lookup, the list of keyboards and mice, device photos,
// keyboard profiles kept in the hub, and the program's own settings. The page names a device; which website is asked is decided in the app (src/core/photos.ts).
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("hub", {
  latestWootingFirmware: () => ipcRenderer.invoke("firmware:wooting"),
  listDevices: () => ipcRenderer.invoke("devices:list"),
  photo: (q) => ipcRenderer.invoke("photo:get", q),
  setPhoto: (q, data) => ipcRenderer.invoke("photo:own", q, data),
  onDevicesChanged: (run) => { ipcRenderer.on("devices:changed", () => run()); },
  idleSeconds: () => ipcRenderer.invoke("idle"),
  profiles: {
    list: () => ipcRenderer.invoke("profiles:list"),
    get: (id) => ipcRenderer.invoke("profiles:get", id),
    save: (profile, over) => ipcRenderer.invoke("profiles:save", profile, over),
    remove: (id) => ipcRenderer.invoke("profiles:remove", id),
  },
  look: ipcRenderer.sendSync("look:get"),
  settings: () => ipcRenderer.invoke("settings:get"),
  saveSettings: (change) => ipcRenderer.invoke("settings:save", change),
  checkUpdate: () => ipcRenderer.invoke("update:check"),
  installUpdate: () => ipcRenderer.invoke("update:install"),
  onUpdateProgress: (run) => { ipcRenderer.on("update:progress", (_e, percent) => run(percent)); },
  onFinish: (run) => { ipcRenderer.on("hub:finish", async () => { try { await run(); } finally { ipcRenderer.send("hub:finished"); } }); },
});
