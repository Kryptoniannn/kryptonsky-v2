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
const { setTimeout: delay } = require("node:timers/promises");
const config = require("./config");
const input = require("./input");
const { focusApp, openApp } = require("./launcher");
const { parseLocal, toolDeclaration, validateSteps } = require("./commands");
const { GeminiLive, callResponse } = require("./gemini");
const { capturePrimary } = require("./screen");
const instructions = require("./prompt");

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let bar;
  let overlay;
  let tray;
  let overlayTimer;
  let session;

  const area = () => screen.getPrimaryDisplay().workArea;
  const tell = (text) => bar?.webContents.send("status", text);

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

  // One desktop step, shared by typed commands and model tool calls.
  async function executeStep(step) {
    switch (step.action) {
      case "open":
        await openApp(step.app);
        return "";
      case "focus":
        await focusApp(step.app);
        return "";
      case "click":
      case "double_click":
      case "right_click":
        input.click(
          step.action === "right_click" ? "right" : "left",
          step.action === "double_click" ? 2 : 1,
        );
        return "";
      case "scroll":
        input.scroll(step.dy);
        return "";
      case "type":
        await input.type(step.text);
        return "";
      case "press":
        input.press(step.text);
        return "";
      case "wait":
        await delay(400);
        return "";
      case "hide":
        bar?.hide();
        return "";
      case "label":
        mark(step.text, step.x, step.y);
        return "";
      case "move":
        input.move(screenPoint(step.x, step.y));
        return "";
      case "drag": {
        await input.drag(
          screenPoint(step.x, step.y),
          screenPoint(step.x2, step.y2),
        );
        return "";
      }
      default:
        throw Error("Unsupported action: " + String(step.action));
    }
  }

  function screenPoint(x, y) {
    const bounds = screen.getPrimaryDisplay().bounds;
    return {
      x: Math.round((x / 1000) * bounds.width),
      y: Math.round((y / 1000) * bounds.height),
    };
  }

  async function runSteps(steps) {
    validateSteps(steps);
    const notes = [];
    for (const step of steps) {
      const note = await executeStep(step);
      if (note) notes.push(note);
    }
    return notes.join(" ");
  }

  async function run(text) {
    const step = parseLocal(text);
    if (step) {
      try {
        await executeStep(step);
        return { status: "Done: " + text };
      } catch (error) {
        return { status: error.message };
      }
    }
    if (session) {
      try {
        session.text(text);
        session.frame(await capturePrimary());
        return { status: "Sent to Gemini Live." };
      } catch (error) {
        return { status: error.message };
      }
    }
    return {
      status:
        "No model is connected yet. Built-in commands still work: open calculator, click, scroll down, type hello, press ctrl+s, label here.",
    };
  }

  async function startSession() {
    if (session) return { ok: true, status: "Already listening." };
    const key = config.apiKey();
    if (!key)
      return {
        ok: false,
        status: "Add your Gemini API key in settings first.",
      };
    const live = new GeminiLive({
      key,
      model: config.model(),
      instructions,
      functions: [toolDeclaration],
      onAudio: (data) => bar?.webContents.send("audio", data),
      onText: (text) => tell(text),
      onInterrupt: () => bar?.webContents.send("interrupt"),
      onCalls: (calls) => answerCalls(calls),
      onEnd: () => {
        if (session === live) session = null;
        tell("Gemini session ended.");
      },
      onError: (message) => tell(message),
    });
    session = live;
    try {
      await live.connect();
    } catch (error) {
      session = null;
      return { ok: false, status: error.message };
    }
    try {
      live.frame(await capturePrimary());
    } catch {}
    return { ok: true, status: "Listening with Gemini Live." };
  }

  async function answerCalls(calls) {
    const live = session;
    const responses = [];
    for (const call of calls) {
      let output;
      try {
        const args = JSON.parse(call.args ?? "{}");
        output = (await runSteps(args.steps ?? args)) || "Done";
      } catch (error) {
        output = "Rejected: " + error.message;
      }
      responses.push(callResponse(call, output));
    }
    if (session !== live) return;
    try {
      live.frame(await capturePrimary());
    } catch {}
    live.results(responses);
  }

  ipcMain.handle("run", (_event, text) => run(String(text ?? "")));
  ipcMain.handle("session-start", () => startSession());
  ipcMain.handle("session-stop", () => {
    session?.close();
    session = null;
    return { status: "Stopped listening." };
  });
  ipcMain.on("audio", (_event, chunk) => {
    if (session) session.audio(Buffer.from(chunk).toString("base64"));
  });
  ipcMain.handle("settings-get", () => ({
    hasKey: !!config.apiKey(),
    key: "",
    model: config.model(),
  }));
  ipcMain.handle("settings-save", (_event, values) => {
    const changes = {};
    if (typeof values?.key === "string" && values.key.trim()) {
      config.setApiKey(values.key);
    }
    if (typeof values?.model === "string" && values.model.trim())
      changes.model = values.model.trim();
    config.save(changes);
    return { hasKey: !!config.apiKey(), model: config.model() };
  });
  ipcMain.on("hide", () => bar?.hide());

  app.whenReady().then(() => {
    config.migrate();
    makeBar();
    makeOverlay();
    makeTray();
    globalShortcut.register("CommandOrControl+Space", toggleBar);
    app.on("activate", showBar);
    if (!config.load().shown) {
      config.save({ shown: true });
      showBar();
    }
  });

  app.on("window-all-closed", () => {});
  app.on("will-quit", () => {
    session?.close();
    globalShortcut.unregisterAll();
  });
  app.on("second-instance", showBar);
}
