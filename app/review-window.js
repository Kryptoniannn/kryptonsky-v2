// A small approval panel in front of a sensitive action. One request at a
// time; anything unexpected (closed panel, timeout, malformed reply) is a no.
const { BrowserWindow, ipcMain, screen } = require("electron");
const path = require("node:path");

let pending;

function askReview({ title, detail }, { timeout = 24000 } = {}) {
  if (pending) return Promise.resolve(false);
  return new Promise((resolve) => {
    const { x, y, width, height } = screen.getPrimaryDisplay().workArea;
    const panel = new BrowserWindow({
      width: 430,
      height: 250,
      x: Math.round(x + width / 2 - 215),
      y: Math.round(y + height / 2 - 125),
      frame: false,
      resizable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      show: false,
      backgroundColor: "#07130f",
      webPreferences: {
        preload: path.join(__dirname, "review-preload.js"),
        contextIsolation: true,
        sandbox: true,
      },
    });
    pending = panel;
    let answered = false;
    const finish = (allow) => {
      if (answered) return;
      answered = true;
      clearTimeout(timer);
      ipcMain.off("review-answer", answer);
      if (!panel.isDestroyed()) panel.destroy();
      pending = null;
      resolve(allow === true);
    };
    const answer = (event, allow) => {
      if (
        !panel.isDestroyed() &&
        event.sender === panel.webContents &&
        event.senderFrame === panel.webContents.mainFrame
      )
        finish(allow);
    };
    const timer = setTimeout(() => finish(false), timeout);
    ipcMain.on("review-answer", answer);
    panel.on("closed", () => finish(false));
    panel.setAlwaysOnTop(true, "floating");
    panel
      .loadFile(path.join(__dirname, "review.html"))
      .then(() => {
        if (panel.isDestroyed()) return;
        panel.webContents.send("review", {
          title,
          detail,
          shortcut:
            process.platform === "darwin" ? "⌘ ⇧ ↵" : "Ctrl + Shift + Enter",
        });
        panel.show();
        panel.focus();
      })
      .catch(() => finish(false));
  });
}

module.exports = { askReview, reviewing: () => !!pending };
