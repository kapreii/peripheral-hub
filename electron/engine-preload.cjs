// The bridge of the helper page that runs the voice filters (src/engine.ts): it gets the settings and says how it goes.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("engine", {
  onConfig: (run) => { ipcRenderer.on("engine:config", (_e, config) => run(config)); },
  onPlay: (run) => { ipcRenderer.on("engine:play", (_e, order) => run(order)); },
  played: (answer) => ipcRenderer.send("engine:played", answer),
  ready: () => ipcRenderer.send("engine:ready"),
  say: (state) => ipcRenderer.send("engine:state", state),
  unblock: () => ipcRenderer.invoke("sound:unblock"),
  meters: (m) => ipcRenderer.send("engine:meters", m),
});
