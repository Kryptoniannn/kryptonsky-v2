const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("krypton", {
  run: (text) => ipcRenderer.invoke("run", text),
  hide: () => ipcRenderer.send("hide"),
  startSession: () => ipcRenderer.invoke("session-start"),
  stopSession: () => ipcRenderer.invoke("session-stop"),
  audio: (chunk) => ipcRenderer.send("audio", chunk),
  settings: () => ipcRenderer.invoke("settings-get"),
  saveSettings: (values) => ipcRenderer.invoke("settings-save", values),
  onAudio: (callback) =>
    ipcRenderer.on("audio", (_event, data) => callback(data)),
  onStatus: (callback) =>
    ipcRenderer.on("status", (_event, text) => callback(text)),
  onInterrupt: (callback) => ipcRenderer.on("interrupt", () => callback()),
  onSettings: (callback) => ipcRenderer.on("settings", () => callback()),
});
