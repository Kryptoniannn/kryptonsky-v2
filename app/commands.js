// The local command language. Everything understood here runs on this
// computer without a model, an account or a network request.

const FOLDERS = new Set([
  "desktop",
  "downloads",
  "documents",
  "pictures",
  "videos",
]);

// Apps that have a fixed, safe launcher on every supported desktop.
const APPS = new Set([
  "calculator",
  "notepad",
  "explorer",
  "paint",
  "settings",
  "browser",
]);

const MODIFIERS = new Map([
  ["ctrl", "ctrl"],
  ["control", "ctrl"],
  ["ctl", "ctrl"],
  ["shift", "shift"],
  ["alt", "alt"],
  ["option", "alt"],
  ["opt", "alt"],
  ["meta", "meta"],
  ["win", "meta"],
  ["windows", "meta"],
  ["super", "meta"],
  ["primary", "primary"],
  ["cmd", "primary"],
  ["command", "primary"],
]);

const KEY_ALIASES = new Map([
  ["return", "enter"],
  ["cr", "enter"],
  ["esc", "escape"],
  ["del", "delete"],
  ["bs", "backspace"],
  ["spacebar", "space"],
  ["pgup", "pageup"],
  ["prior", "pageup"],
  ["pgdn", "pagedown"],
  ["next", "pagedown"],
  ["arrowup", "up"],
  ["arrowdown", "down"],
  ["arrowleft", "left"],
  ["arrowright", "right"],
  ["minus", "-"],
  ["dash", "-"],
  ["equal", "="],
  ["comma", ","],
  ["period", "."],
  ["dot", "."],
  ["slash", "/"],
]);

const NAMED_KEYS = new Set([
  "enter",
  "tab",
  "space",
  "escape",
  "backspace",
  "delete",
  "insert",
  "home",
  "end",
  "left",
  "right",
  "up",
  "down",
  "pageup",
  "pagedown",
  "-",
  "=",
  ",",
  ".",
  "/",
  "[",
  "]",
]);
for (let n = 1; n <= 12; n++) NAMED_KEYS.add("f" + n);
for (let code = 0; code < 26; code++)
  NAMED_KEYS.add(String.fromCharCode(97 + code));
for (let digit = 0; digit <= 9; digit++) NAMED_KEYS.add(String(digit));

const MAX_STEPS = 8;

// "Ctrl + Shift + T" -> ["ctrl", "shift", "t"]. Unknown modifiers are kept so
// the caller can reject the chord as a whole.
function chordParts(raw) {
  return String(raw)
    .toLowerCase()
    .replace(/\s*\+\s*/g, "+")
    .trim()
    .split("+")
    .map((part, index, all) => {
      if (index === all.length - 1) return KEY_ALIASES.get(part) ?? part;
      return MODIFIERS.get(part) ?? part;
    });
}

function isModifier(part) {
  return (
    part === "ctrl" ||
    part === "shift" ||
    part === "alt" ||
    part === "meta" ||
    part === "primary"
  );
}

function isSupportedChord(raw) {
  const parts = chordParts(raw);
  if (!parts.length || parts.length > 5) return false;
  const key = parts.at(-1);
  if (!NAMED_KEYS.has(key)) return false;
  return parts.slice(0, -1).every(isModifier);
}

function canonicalChord(raw) {
  return chordParts(raw).join("+");
}

// One spoken or typed line -> one step object, or null when the line needs a
// model (or is not a command at all).
function parseLocal(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  let match;

  if (
    (match = /^open\s+(?:the\s+|my\s+)?(.+?)(?:\s+(?:app|folder))?$/i.exec(
      text,
    ))
  ) {
    const name = match[1].trim().toLowerCase();
    // A compound request ("open notepad and type hello") belongs to the model.
    if (/\b(?:and|then)\b/.test(name)) return null;
    if (/^[\p{L}\p{N} .&'’+\-()]{2,64}$/u.test(name) && !/\.exe$/i.test(name))
      return { action: "open", app: name };
    return null;
  }
  if ((match = /^type\s+([\s\S]+)$/i.exec(text)))
    return { action: "type", text: match[1] };
  if ((match = /^label\s+([\s\S]+)$/i.exec(text)))
    return { action: "label", text: match[1], x: 500, y: 400 };
  if ((match = /^press\s+([\s\S]+)$/i.exec(text))) {
    if (!isSupportedChord(match[1])) return null;
    return { action: "press", text: canonicalChord(match[1]) };
  }
  if (/^(?:hide|close|dismiss|stop)(?:\s+(?:the\s+)?bar)?$/i.test(text))
    return { action: "hide" };
  if (/^show (?:the )?log$/i.test(text)) return { action: "log" };
  if ((match = /^scroll\s+(up|down)(?:\s+(\d+))?$/i.exec(text))) {
    const amount = match[2] ? Math.min(3000, Math.max(1, +match[2])) : 600;
    return { action: "scroll", dy: match[1] === "up" ? -amount : amount };
  }
  if (
    (match = /^drag\s+(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})$/i.exec(
      text,
    ))
  )
    return {
      action: "drag",
      x: Math.min(1000, +match[1]),
      y: Math.min(1000, +match[2]),
      x2: Math.min(1000, +match[3]),
      y2: Math.min(1000, +match[4]),
    };
  if ((match = /^(triple|quadruple) click$/i.exec(text)))
    return {
      action: "click",
      count: match[1].toLowerCase() === "triple" ? 3 : 4,
    };
  if ((match = /^click (\d) times?$/i.exec(text)))
    return { action: "click", count: Math.min(5, Math.max(1, +match[1])) };
  if (/^middle\s*click$/i.test(text)) return { action: "middle_click" };
  if ((match = /^(?:(left|right|middle) )?mouse (down|up)$/i.exec(text)))
    return {
      action: "mouse_" + match[2].toLowerCase(),
      button: match[1]?.toLowerCase() ?? "left",
    };
  if ((match = /^scroll (left|right)(?:\s+(\d+))?$/i.exec(text)))
    return {
      action: "scroll",
      dy: 0,
      dx:
        (match[1] === "left" ? -1 : 1) *
        (match[2] ? Math.min(3000, Math.max(1, +match[2])) : 600),
    };
  if (/^show (?:the )?numbers$/i.test(text))
    return { action: "numbers", command: "show" };
  if (/^hide (?:the )?numbers$/i.test(text))
    return { action: "numbers", command: "hide" };
  if ((match = /^click (?:number )?(\d{1,2})$/i.exec(text)))
    return { action: "numbers", command: "click", number: +match[1] };
  if (/^double\s*click$/i.test(text)) return { action: "double_click" };
  if (/^right\s*click$/i.test(text)) return { action: "right_click" };
  if (/^click$/i.test(text)) return { action: "click" };
  return null;
}

// Steps proposed by a model go through the same shape checks as local ones.
function validateSteps(steps) {
  if (!Array.isArray(steps) || !steps.length || steps.length > MAX_STEPS)
    throw Error(`Expected 1-${MAX_STEPS} actions`);
  const allowed = new Set([
    "open",
    "focus",
    "move",
    "click",
    "double_click",
    "right_click",
    "middle_click",
    "mouse_down",
    "mouse_up",
    "scroll",
    "press",
    "type",
    "label",
    "drag",
    "numbers",
    "wait",
    "hide",
    "log",
  ]);
  const position = (n) =>
    typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1000;
  for (const step of steps) {
    if (!step || !allowed.has(step.action))
      throw Error("Unsupported action: " + String(step?.action).slice(0, 20));
    if (["open", "focus"].includes(step.action)) {
      if (typeof step.app !== "string" || !step.app.trim())
        throw Error("Missing app name");
      if (
        !/^[\p{L}\p{N} .&'’+\-()]{2,64}$/u.test(step.app) ||
        /\.exe$/i.test(step.app) ||
        /\b(?:and|then)\b/i.test(step.app)
      )
        throw Error("Unsupported app");
    }
    if (step.action === "press" && !isSupportedChord(step.text))
      throw Error("Unsupported shortcut: " + String(step.text).slice(0, 40));
    if (step.action === "type" && typeof step.text !== "string")
      throw Error("Missing text");
    if (step.action === "scroll" && !Number.isFinite(step.dy))
      throw Error("Missing scroll amount");
    if (
      step.action === "scroll" &&
      step.dx != null &&
      !Number.isFinite(step.dx)
    )
      throw Error("Missing scroll amount");
    if (
      step.count != null &&
      !(Number.isInteger(step.count) && step.count >= 1 && step.count <= 5)
    )
      throw Error("Invalid click count");
    if (
      step.button != null &&
      !["left", "right", "middle"].includes(step.button)
    )
      throw Error("Invalid mouse button");
    if (
      ["move", "label"].includes(step.action) &&
      !(position(step.x) && position(step.y))
    )
      throw Error("Missing position");
    if (
      step.action === "drag" &&
      !(
        position(step.x) &&
        position(step.y) &&
        position(step.x2) &&
        position(step.y2)
      )
    )
      throw Error("Missing drag points");
    if (
      step.action === "numbers" &&
      step.number != null &&
      !(Number.isInteger(step.number) && step.number >= 1 && step.number <= 60)
    )
      throw Error("Invalid number");
  }
  return steps;
}

const number = { type: "number", minimum: 0, maximum: 1000 };

// The declaration a model sees for the desktop tool.
const toolDeclaration = {
  name: "desktop",
  description: `Perform 1-${MAX_STEPS} ordered desktop actions per call and inspect the new screen before the next batch. Positions use 0 to 1000 on each axis with the origin at the top left. Click with x,y at the center of the target; click without coordinates uses the pointer. Use drag to draw a stroke or select a range by holding the button from x,y to x2,y2. Use focus to bring an already running app to the front and open to start one.`,
  parameters: {
    type: "object",
    required: ["steps"],
    properties: {
      steps: {
        type: "array",
        minItems: 1,
        maxItems: MAX_STEPS,
        items: {
          type: "object",
          required: ["action"],
          properties: {
            action: {
              type: "string",
              enum: [
                "open",
                "focus",
                "move",
                "click",
                "double_click",
                "right_click",
                "middle_click",
                "mouse_down",
                "mouse_up",
                "scroll",
                "press",
                "type",
                "label",
                "drag",
                "numbers",
                "wait",
                "hide",
              ],
            },
            x: number,
            y: number,
            x2: number,
            y2: number,
            app: {
              type: "string",
              description: "App display name for open or focus.",
            },
            text: {
              type: "string",
              description:
                "Text to type, a key chord for press (for example ctrl+s, alt+f4, f5) or a label.",
            },
            dy: {
              type: "integer",
              description: "Scroll amount. Positive down.",
            },
            dx: {
              type: "integer",
              description: "Horizontal scroll amount. Positive right.",
            },
            count: {
              type: "integer",
              minimum: 1,
              maximum: 5,
              description: "Click count, for example 2 or 3.",
            },
            button: {
              type: "string",
              enum: ["left", "right", "middle"],
              description: "Mouse button for mouse_down, mouse_up and drag.",
            },
            ms: {
              type: "integer",
              minimum: 100,
              maximum: 5000,
              description: "Milliseconds to wait, for the wait action.",
            },
            number: {
              type: "integer",
              minimum: 1,
              maximum: 60,
              description:
                "With action numbers: leave out to show the badges, or give the badge number to click it.",
            },
          },
        },
      },
    },
  },
};

module.exports = {
  APPS,
  FOLDERS,
  MAX_STEPS,
  canonicalChord,
  chordParts,
  isSupportedChord,
  parseLocal,
  toolDeclaration,
  validateSteps,
};
