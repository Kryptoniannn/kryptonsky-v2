const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("kryptonMark", {
  onMark: (callback) =>
    ipcRenderer.on("mark", (_event, mark) => callback(mark)),
  onNumbers: (callback) =>
    ipcRenderer.on("numbers", (_event, points) => callback(points)),
});
