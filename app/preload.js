const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("krypton", {
  run: (text) => ipcRenderer.invoke("run", text),
  hide: () => ipcRenderer.send("hide"),
});
