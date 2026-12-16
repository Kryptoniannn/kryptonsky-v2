const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  globalShortcut,
  ipcMain,
  nativeImage,
  screen,
  shell,
} = require("electron");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const config = require("./config");
const log = require("./log");
const input = require("./input");
const { focusApp, openApp } = require("./launcher");
const { parseLocal, toolDeclaration, validateSteps } = require("./commands");
const { invokeControl, listControls } = require("./controls");
const { GeminiLive, callArguments, callResponse } = require("./gemini");
const { capturePrimary } = require("./screen");
const { askReview } = require("./review-window");
const { snapToControl, snapToTitleBar } = require("./snap");
const { describe, shouldAsk } = require("./policy");
const workflows = require("./workflows");
const instructions = require("./prompt");

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let bar;
  let overlay;
  let tray;
  let overlayTimer;
  let session;
  let recentCalls = [];
  let numbers = null;
  let numbersTimer;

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
    // Windows can drop the topmost flag while the window is hidden, so it
    // is re-asserted every time the bar comes back.
    bar.setAlwaysOnTop(true, "floating");
    bar.show();
    bar.moveTop();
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

  function clearNumbers() {
    numbers = null;
    clearTimeout(numbersTimer);
    overlay?.webContents.send("numbers", []);
  }

  function showNumbers() {
    if (!overlay || !numbers) return;
    overlay.setBounds(screen.getPrimaryDisplay().bounds);
    overlay.showInactive();
    overlay.webContents.send(
      "numbers",
      numbers.items.map((item, index) => ({
        n: index + 1,
        x: Math.round(item.x + 8),
        y: Math.round(item.y + 8),
      })),
    );
  }

  // Number badges over the front window's controls. A number is only valid
  // for the next twenty seconds and only for the list it was drawn from.
  async function numbersStep(step) {
    if (step.command === "show") {
      const { rows: items } = await listControls();
      if (!items.length)
        return "No numbered controls were found in the front window.";
      numbers = { items, expires: Date.now() + 20000 };
      showNumbers();
      clearTimeout(numbersTimer);
      numbersTimer = setTimeout(clearNumbers, 20000);
      return "Say or type a number, or “hide numbers”.";
    }
    if (step.command === "hide") {
      clearNumbers();
      return "Numbers hidden.";
    }
    if (step.command === "click") {
      const item =
        numbers && Date.now() < numbers.expires
          ? numbers.items[step.number - 1]
          : null;
      if (!item) return "No matching number. Try “show numbers”.";
      const reply = await invokeControl(step.number, item.name);
      clearNumbers();
      if (reply.click) {
        input.move({ x: reply.x, y: reply.y });
        input.click("left", 1);
      }
      return "Clicked " + item.name + ".";
    }
    return "Unknown numbers command.";
  }

  function makeTray() {
    const icon = nativeImage.createFromPath(
      path.join(__dirname, "..", "assets", "icon.png"),
    );
    tray = new Tray(icon.resize({ width: 16, height: 16 }));
    tray.setToolTip("KryptonSky");
    const menu = () =>
      Menu.buildFromTemplate([
        { label: "Show KryptonSky", click: showBar },
        {
          label: "Settings…",
          click: () => {
            showBar();
            bar?.webContents.send("settings");
          },
        },
        {
          label: session ? "Stop listening" : "Listening off",
          enabled: !!session,
          click: () => {
            clearInterval(session?.timer);
            session?.close();
            session = null;
            tell("Stopped listening.");
          },
        },
        { type: "separator" },
        { label: "Quit KryptonSky", click: () => app.quit() },
      ]);
    tray.setContextMenu(menu());
    tray.on("right-click", () => tray.setContextMenu(menu()));
    tray.on("click", toggleBar);
  }

  // Ask before a sensitive action unless the saved mode allows it.
  async function gate(step) {
    const mode = config.load().reviewMode;
    if (!shouldAsk(mode === "clicks" || mode === "never" ? mode : "all", step))
      return;
    const allowed = await askReview({
      title: "Review this action",
      detail: describe(step),
    });
    log.info("review", { action: step.action, allowed });
    if (!allowed) throw Error("Action cancelled by the user.");
  }

  // One desktop step, shared by typed commands and model tool calls. What the
  // person typed themselves runs directly; model and replay steps are gated.
  async function executeStep(step, { review = true } = {}) {
    if (review) await gate(step);
    log.debug("step", { action: step.action });
    switch (step.action) {
      case "open":
        await openApp(step.app);
        log.info("opened app", { app: step.app });
        return "";
      case "focus":
        await focusApp(step.app);
        log.info("focused app", { app: step.app });
        return "";
      case "click":
      case "double_click":
      case "right_click":
      case "middle_click": {
        // A click with coordinates goes to that point, not wherever the
        // pointer happens to be, and snaps onto the real control there.
        let target = null;
        if (step.x != null && step.y != null) {
          const raw = screenPoint(step.x, step.y);
          const snapped = await snapPoint(raw);
          target = snapped ?? raw;
          if (snapped)
            log.info("click snapped", {
              name: snapped.name,
              from: [raw.x, raw.y],
              to: [snapped.x, snapped.y],
            });
          input.move(target);
        }
        const button =
          step.action === "right_click"
            ? "right"
            : step.action === "middle_click"
              ? "middle"
              : "left";
        const count = step.action === "double_click" ? 2 : (step.count ?? 1);
        input.click(button, count);
        return target
          ? `Clicked${target.name ? ' "' + target.name + '"' : ""} at ${target.x},${target.y}.`
          : "Clicked at the pointer.";
      }
      case "mouse_down":
      case "mouse_up":
        if (step.x != null && step.y != null)
          input.move(screenPoint(step.x, step.y));
        if (step.action === "mouse_down") input.mouseDown(step.button);
        else input.mouseUp(step.button);
        return "";
      case "scroll":
        if (step.x != null && step.y != null)
          input.move(screenPoint(step.x, step.y));
        input.scroll(step.dy, step.dx);
        return "";
      case "type":
        await input.type(step.text);
        return "";
      case "press":
        input.press(step.text);
        return "";
      case "wait": {
        const ms = Math.min(5000, Math.max(100, Number(step.ms) || 400));
        await delay(ms);
        return "";
      }
      case "hide":
        bar?.hide();
        return "";
      case "log":
        await shell.openPath(log.file());
        return "";
      case "label":
        mark(step.text, step.x, step.y);
        return "";
      case "numbers":
        return numbersStep({
          command: step.number ? "click" : "show",
          number: step.number,
        });
      case "move": {
        const at = screenPoint(step.x, step.y);
        input.move(at);
        return `Pointer at ${at.x},${at.y}.`;
      }
      case "drag": {
        await input.drag(
          screenPoint(step.x, step.y),
          screenPoint(step.x2, step.y2),
          step.button ?? "left",
        );
        return "";
      }
      default:
        throw Error("Unsupported action: " + String(step.action));
    }
  }

  // The model estimates coordinates from a small screenshot, so a click is
  // snapped to the real control under (or very near) the point when Windows
  // exposes one. The list is cached briefly to keep clicks responsive.
  let controlCache = { at: 0, snapshot: { window: null, rows: [] } };
  async function frontControls() {
    if (performance.now() - controlCache.at < 4000)
      return controlCache.snapshot;
    const snapshot = await listControls().catch(() => ({
      window: null,
      rows: [],
    }));
    controlCache = { at: performance.now(), snapshot };
    return snapshot;
  }
  async function snapPoint(point) {
    const snapshot = await frontControls();
    // Caption buttons first: many windows (Notepad included) never expose
    // them to accessibility, and a toolbar button just below the title bar
    // must not steal a click meant for Maximize or Close.
    return (
      snapToTitleBar(snapshot.window, point) ??
      snapToControl(snapshot.rows, point)
    );
  }

  // Exact positions of the front window's controls as text, so the model
  // does not have to guess x,y from a compressed screenshot.
  async function controlHint() {
    const { rows: items } = await frontControls().catch(() => ({ rows: [] }));
    if (!items.length) return "";
    const { width, height } = screen.getPrimaryDisplay().bounds;
    const rows = items
      .slice(0, 24)
      .map((item) => [
        item.role,
        item.name.slice(0, 40),
        Math.round(((item.x + item.w / 2) / width) * 1000),
        Math.round(((item.y + item.h / 2) / height) * 1000),
      ]);
    return (
      "\nControls in the front window as [role, name, x, y] (0-1000): " +
      JSON.stringify(rows)
    );
  }

  // True when the two JPEG frames differ beyond JPEG noise.
  function framesDiffer(base64A, base64B) {
    try {
      const a = nativeImage
        .createFromBuffer(Buffer.from(base64A, "base64"))
        .toBitmap();
      const b = nativeImage
        .createFromBuffer(Buffer.from(base64B, "base64"))
        .toBitmap();
      if (a.length !== b.length) return true;
      const limit = Math.ceil((a.length / 4) * 0.002);
      let different = 0;
      for (let i = 0; i < a.length; i += 4) {
        if (
          Math.abs(a[i] - b[i]) +
            Math.abs(a[i + 1] - b[i + 1]) +
            Math.abs(a[i + 2] - b[i + 2]) >
            60 &&
          ++different > limit
        )
          return true;
      }
      return false;
    } catch {
      return true;
    }
  }

  function screenPoint(x, y) {
    const bounds = screen.getPrimaryDisplay().bounds;
    return {
      x: Math.round((x / 1000) * bounds.width),
      y: Math.round((y / 1000) * bounds.height),
    };
  }

  // Keys and clicks go to the focused window. The bar is usually focused,
  // so it steps aside for the action and comes back afterwards.
  async function withFocusReleased(task, { restore = true } = {}) {
    const release =
      !!bar && !bar.isDestroyed() && bar.isVisible() && bar.isFocused();
    if (release) {
      bar.hide();
      await delay(150);
    }
    try {
      return await task();
    } finally {
      if (release && restore && bar && !bar.isDestroyed()) showBar();
    }
  }

  async function runSteps(steps) {
    validateSteps(steps);
    return withFocusReleased(
      async () => {
        const notes = [];
        for (const step of steps) {
          const note = await executeStep(step);
          if (note) notes.push(note);
        }
        return notes.join(" ");
      },
      { restore: !steps.some((step) => step.action === "hide") },
    );
  }

  async function run(text) {
    // Workflows come first: their names could otherwise look like app names.
    const flow =
      /^(save|run|delete) workflow\s+([\w-]+)(?::\s*([\s\S]+))?$/i.exec(text);
    if (flow) {
      try {
        const [, verb, name, body] = flow.map((part) =>
          typeof part === "string" ? part.trim() : part,
        );
        if (verb.toLowerCase() === "save") {
          const count = workflows.define(name, body);
          return { status: `Saved workflow ${name} with ${count} steps.` };
        }
        if (verb.toLowerCase() === "delete") {
          workflows.remove(name);
          return { status: `Deleted workflow ${name}.` };
        }
        const steps = workflows.get(name);
        for (const step of steps) await executeStep(step);
        return { status: `Ran workflow ${name}.` };
      } catch (error) {
        return { status: error.message };
      }
    }
    if (/^list workflows$/i.test(text.trim())) {
      const names = Object.keys(workflows.list());
      return {
        status: names.length
          ? "Workflows: " + names.join(", ")
          : "No workflows are saved yet.",
      };
    }
    const step = parseLocal(text);
    if (step) {
      log.info("command", { text: text.slice(0, 200) });
      try {
        const note = await withFocusReleased(
          () => executeStep(step, { review: false }),
          { restore: step.action !== "hide" },
        );
        log.info("command done", { action: step.action });
        return { status: note || "Done: " + text };
      } catch (error) {
        log.warn("command failed", {
          action: step.action,
          message: error.message,
        });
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
      onInputText: (text) => tell("Heard: " + text),
      onCalls: (calls) => answerCalls(calls),
      onEnd: () => {
        clearInterval(live.timer);
        if (session === live) session = null;
        log.info("session end");
        tell("Gemini session ended.");
      },
      onError: (message) => {
        log.warn("session error", { message });
        tell(message);
      },
    });
    session = live;
    log.info("session start", { model: config.model() });
    try {
      await live.connect();
    } catch (error) {
      session = null;
      log.error("session connect failed", { message: error.message });
      return { ok: false, status: error.message };
    }
    // Live screen: the model sees the screen about once a second while the
    // session is open, so it can follow changes without asking first.
    const sendFrame = async () => {
      try {
        live.frame(await capturePrimary());
      } catch {}
    };
    await sendFrame();
    live.timer = setInterval(() => {
      if (session !== live) return clearInterval(live.timer);
      sendFrame();
    }, 1000);
    return { ok: true, status: "Listening with Gemini Live · screen shared" };
  }

  async function answerCalls(calls) {
    const live = session;
    const responses = [];
    for (const call of calls) {
      let output;
      let after = null;
      try {
        const args = callArguments(call);
        const signature = call.name + ":" + JSON.stringify(args);
        log.info("tool call", { call: signature.slice(0, 300) });
        // A call already made twice in this stretch gets no third run.
        recentCalls.push(signature);
        if (recentCalls.length > 8) recentCalls.shift();
        const repeats = recentCalls.filter((item) => item === signature).length;
        if (repeats > 2)
          output =
            "This action already ran twice. Do something different or check the screen.";
        else {
          const before = await capturePrimary().catch(() => null);
          output = (await runSteps(args.steps ?? args)) || "Done";
          after = await capturePrimary().catch(() => null);
          // Real evidence for the model instead of its own optimism.
          if (before && after)
            output += framesDiffer(before, after)
              ? " The screen changed."
              : " No visible screen change: the action may not have worked.";
          output += await controlHint();
        }
      } catch (error) {
        output = "Rejected: " + error.message;
      }
      log.info("tool result", { output: String(output).slice(0, 300) });
      responses.push(callResponse(call, output));
    }
    if (session !== live) return;
    try {
      live.frame(after ?? (await capturePrimary()));
    } catch {}
    live.results(responses);
  }

  ipcMain.handle("run", (_event, text) => run(String(text ?? "")));
  ipcMain.handle("session-start", () => startSession());
  ipcMain.handle("session-stop", () => {
    clearInterval(session?.timer);
    session?.close();
    session = null;
    return { status: "Stopped listening." };
  });
  ipcMain.on("audio", (_event, chunk) => {
    if (session) session.audio(Buffer.from(chunk).toString("base64"));
  });
  const settingsView = () => ({
    hasKey: !!config.apiKey(),
    key: "",
    model: config.model(),
    reviewMode: ["clicks", "never"].includes(config.load().reviewMode)
      ? config.load().reviewMode
      : "all",
  });
  ipcMain.handle("settings-get", settingsView);
  ipcMain.handle("settings-save", (_event, values) => {
    const changes = {};
    if (typeof values?.key === "string" && values.key.trim()) {
      config.setApiKey(values.key);
    }
    if (typeof values?.model === "string" && values.model.trim())
      changes.model = values.model.trim();
    if (["all", "clicks", "never"].includes(values?.reviewMode))
      changes.reviewMode = values.reviewMode;
    config.save(changes);
    return settingsView();
  });
  ipcMain.on("hide", () => bar?.hide());

  app.whenReady().then(() => {
    log.info("app start", { version: app.getVersion() });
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

  process.on("unhandledRejection", (reason) =>
    log.error("unhandled rejection", {
      message: String(reason?.message ?? reason).slice(0, 300),
    }),
  );
  process.on("uncaughtException", (error) =>
    log.error("uncaught exception", {
      message: String(error?.message ?? error).slice(0, 300),
    }),
  );

  app.on("window-all-closed", () => {});
  app.on("will-quit", () => {
    clearInterval(session?.timer);
    session?.close();
    globalShortcut.unregisterAll();
  });
  app.on("second-instance", showBar);
}
