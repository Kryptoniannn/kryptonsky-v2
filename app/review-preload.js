const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("review", {
  onAsk: (callback) => ipcRenderer.on("review", (_event, ask) => callback(ask)),
  answer: (allow) => ipcRenderer.send("review-answer", allow === true),
});
