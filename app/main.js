const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  globalShortcut,
  ipcMain,
  nativeImage,
  screen,
} = require("electron");
const path = require("node:path");
const config = require("./config");
const input = require("./input");
const { openApp } = require("./launcher");
const { parseLocal } = require("./commands");

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let bar;
  let overlay;
  let tray;
  let overlayTimer;

  const area = () => screen.getPrimaryDisplay().workArea;

  function placeBar() {
    const { x, y, width } = area();
    const size = bar.getBounds();
    bar.setPosition(
      Math.round(x + (width - size.width) / 2),
      Math.round(y + 18),
      false,
    );
  }

  function showBar() {
    placeBar();
    bar.show();
    bar.focus();
  }

  function toggleBar() {
    if (!bar) return;
    if (bar.isVisible() && bar.isFocused()) bar.hide();
    else showBar();
  }

  function makeBar() {
    bar = new BrowserWindow({
      width: 640,
      height: 132,
      frame: false,
      transparent: true,
      resizable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, "preload.js"),
        contextIsolation: true,
        sandbox: true,
      },
    });
    bar.setAlwaysOnTop(true, "floating");
    bar.loadFile(path.join(__dirname, "bar.html"));
    bar.on("closed", () => (bar = null));
  }

  function makeOverlay() {
    const bounds = screen.getPrimaryDisplay().bounds;
    overlay = new BrowserWindow({
      ...bounds,
      frame: false,
      transparent: true,
      focusable: false,
      skipTaskbar: true,
      show: false,
      hasShadow: false,
      webPreferences: {
        preload: path.join(__dirname, "overlay-preload.js"),
        contextIsolation: true,
        sandbox: true,
      },
    });
    overlay.setIgnoreMouseEvents(true, { forward: true });
    overlay.setAlwaysOnTop(true, "screen-saver");
    overlay.loadFile(path.join(__dirname, "overlay.html"));
    overlay.on("closed", () => (overlay = null));
  }

  function mark(text, x = 500, y = 400) {
    if (!overlay) return;
    const { width, height } = screen.getPrimaryDisplay().bounds;
    const point = {
      x: Math.round((x / 1000) * width),
      y: Math.round((y / 1000) * height),
    };
    overlay.setBounds(screen.getPrimaryDisplay().bounds);
    overlay.showInactive();
    overlay.webContents.send("mark", { text, ...point });
    clearTimeout(overlayTimer);
    overlayTimer = setTimeout(() => overlay?.hide(), 7000);
  }

  function makeTray() {
    const icon = nativeImage.createFromPath(
      path.join(__dirname, "..", "assets", "icon.png"),
    );
    tray = new Tray(icon.resize({ width: 16, height: 16 }));
    tray.setToolTip("KryptonSky");
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: "Show KryptonSky", click: showBar },
        { type: "separator" },
        { label: "Quit KryptonSky", click: () => app.quit() },
      ]),
    );
    tray.on("click", toggleBar);
  }

  async function run(text) {
    const step = parseLocal(text);
    if (!step)
      return {
        status:
          "No model is connected yet. Built-in commands still work: open calculator, click, scroll down, type hello, press ctrl+s, label here.",
      };
    try {
      switch (step.action) {
        case "open":
          await openApp(step.app);
          break;
        case "click":
        case "double_click":
        case "right_click":
          input.click(
            step.action === "right_click" ? "right" : "left",
            step.action === "double_click" ? 2 : 1,
          );
          break;
        case "scroll":
          input.scroll(step.dy);
          break;
        case "type":
          await input.type(step.text);
          break;
        case "press":
          input.press(step.text);
          break;
        case "drag": {
          const bounds = screen.getPrimaryDisplay().bounds;
          const point = (nx, ny) => ({
            x: Math.round((nx / 1000) * bounds.width),
            y: Math.round((ny / 1000) * bounds.height),
          });
          await input.drag(point(step.x, step.y), point(step.x2, step.y2));
          break;
        }
        case "label":
          mark(step.text, step.x, step.y);
          break;
        case "hide":
          bar?.hide();
          return { status: "" };
        default:
          return { status: "Unsupported action." };
      }
      return { status: "Done: " + text };
    } catch (error) {
      return { status: error.message };
    }
  }

  ipcMain.handle("run", (_event, text) => run(String(text ?? "")));
  ipcMain.on("hide", () => bar?.hide());

  app.whenReady().then(() => {
    config.load();
    makeBar();
    makeOverlay();
    makeTray();
    globalShortcut.register("CommandOrControl+Space", toggleBar);
    app.on("activate", showBar);
    // The first launch shows the bar so nobody has to guess the shortcut.
    if (!config.load().shown) {
      config.save({ shown: true });
      showBar();
    }
  });

  app.on("window-all-closed", () => {});
  app.on("will-quit", () => globalShortcut.unregisterAll());
  app.on("second-instance", showBar);
}
