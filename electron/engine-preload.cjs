// The bridge of the helper page that runs the voice filters (src/engine.ts): it gets the settings and says how it goes.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("engine", {
  onConfig: (run) => { ipcRenderer.on("engine:config", (_e, config) => run(config)); },
  ready: () => ipcRenderer.send("engine:ready"),
  say: (state) => ipcRenderer.send("engine:state", state),
  meters: (m) => ipcRenderer.send("engine:meters", m),
});
