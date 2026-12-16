// Windows input through SendInput. No shell, no helper process: one FFI
// binding, fixed structures and a small key table of our own.
const koffi = require("koffi");
const { canonicalChord } = require("../commands");

const user32 = koffi.load("user32.dll");

const POINT = koffi.struct("KS_POINT", { x: "int32", y: "int32" });
const KEYBDINPUT = koffi.struct("KS_KEYBDINPUT", {
  wVk: "uint16",
  wScan: "uint16",
  dwFlags: "uint32",
  time: "uint32",
  dwExtraInfo: "uintptr_t",
});
const MOUSEINPUT = koffi.struct("KS_MOUSEINPUT", {
  dx: "int32",
  dy: "int32",
  mouseData: "uint32",
  dwFlags: "uint32",
  time: "uint32",
  dwExtraInfo: "uintptr_t",
});
const INPUTUNION = koffi.union("KS_INPUTUNION", {
  ki: KEYBDINPUT,
  mi: MOUSEINPUT,
});
const INPUT = koffi.struct("KS_INPUT", { type: "uint32", u: INPUTUNION });

const SendInput = user32.func("uint32_t SendInput(uint32_t, KS_INPUT *, int)");
const SetCursorPos = user32.func("bool SetCursorPos(int, int)");
const GetCursorPos = user32.func("bool GetCursorPos(_Out_ KS_POINT *)");

const KEYEVENTF_EXTENDED = 0x0001;
const KEYEVENTF_KEYUP = 0x0002;
const KEYEVENTF_UNICODE = 0x0004;

const MOUSEEVENTF_MOVE = 0x0001;
const MOUSEEVENTF_LEFTDOWN = 0x0002;
const MOUSEEVENTF_LEFTUP = 0x0004;
const MOUSEEVENTF_RIGHTDOWN = 0x0008;
const MOUSEEVENTF_RIGHTUP = 0x0010;
const MOUSEEVENTF_MIDDLEDOWN = 0x0020;
const MOUSEEVENTF_MIDDLEUP = 0x0040;
const MOUSEEVENTF_WHEEL = 0x0800;
const MOUSEEVENTF_HWHEEL = 0x1000;

function buttonFlags(button) {
  if (button === "right") return [MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP];
  if (button === "middle")
    return [MOUSEEVENTF_MIDDLEDOWN, MOUSEEVENTF_MIDDLEUP];
  return [MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP];
}

const VK = new Map([
  ["enter", 0x0d],
  ["tab", 0x09],
  ["space", 0x20],
  ["escape", 0x1b],
  ["backspace", 0x08],
  ["delete", 0x2e],
  ["insert", 0x2d],
  ["home", 0x24],
  ["end", 0x23],
  ["left", 0x25],
  ["up", 0x26],
  ["right", 0x27],
  ["down", 0x28],
  ["pageup", 0x21],
  ["pagedown", 0x22],
  ["-", 0xbd],
  ["=", 0xbb],
  [",", 0xbc],
  [".", 0xbe],
  ["/", 0xbf],
  ["[", 0xdb],
  ["]", 0xdd],
  ["ctrl", 0x11],
  ["primary", 0x11],
  ["shift", 0x10],
  ["alt", 0x12],
  ["meta", 0x5b],
]);
for (let n = 1; n <= 12; n++) VK.set("f" + n, 0x6f + n);
for (let code = 0; code < 26; code++)
  VK.set(String.fromCharCode(97 + code), 0x41 + code);
for (let digit = 0; digit <= 9; digit++) VK.set(String(digit), 0x30 + digit);

const EXTENDED = new Set([
  "insert",
  "delete",
  "home",
  "end",
  "left",
  "up",
  "right",
  "down",
  "pageup",
  "pagedown",
]);

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function sendKeyboard(vk, scan, flags) {
  const event = {
    type: 1,
    u: {
      ki: { wVk: vk, wScan: scan, dwFlags: flags, time: 0, dwExtraInfo: 0 },
    },
  };
  if (SendInput(1, [event], koffi.sizeof(INPUT)) !== 1)
    throw Error("Windows blocked the keyboard input.");
}

function sendMouse(flags, data = 0) {
  const event = {
    type: 0,
    u: {
      mi: {
        dx: 0,
        dy: 0,
        mouseData: data,
        dwFlags: flags,
        time: 0,
        dwExtraInfo: 0,
      },
    },
  };
  if (SendInput(1, [event], koffi.sizeof(INPUT)) !== 1)
    throw Error("Windows blocked the mouse input.");
}

function cursor() {
  const point = { x: 0, y: 0 };
  if (!GetCursorPos(point)) throw Error("Could not read the pointer.");
  return point;
}

function move(point) {
  if (!SetCursorPos(Math.round(point.x), Math.round(point.y)))
    throw Error("Could not move the pointer.");
}

function click(button = "left", count = 1) {
  const [down, up] = buttonFlags(button);
  for (let i = 0; i < count; i++) {
    sendMouse(down);
    sendMouse(up);
  }
}

// Hold and release separately, so a drag can span several steps.
function mouseDown(button = "left") {
  sendMouse(buttonFlags(button)[0]);
}

function mouseUp(button = "left") {
  sendMouse(buttonFlags(button)[1]);
}

function scroll(dy, dx = 0) {
  if (dy) sendMouse(MOUSEEVENTF_WHEEL, -dy >>> 0);
  if (dx) sendMouse(MOUSEEVENTF_HWHEEL, -dx >>> 0);
}

function press(chord) {
  const parts = canonicalChord(chord).split("+");
  const key = parts.pop();
  const vk = VK.get(key);
  if (vk === undefined) throw Error("Unsupported shortcut: " + chord);
  const held = [];
  try {
    for (const part of parts) {
      const code = VK.get(part);
      if (code === undefined) throw Error("Unsupported shortcut: " + chord);
      held.push(code);
      sendKeyboard(code, 0, 0);
    }
    const extended = EXTENDED.has(key) ? KEYEVENTF_EXTENDED : 0;
    sendKeyboard(vk, 0, extended);
    sendKeyboard(vk, 0, extended | KEYEVENTF_KEYUP);
  } finally {
    for (const code of held.reverse()) sendKeyboard(code, 0, KEYEVENTF_KEYUP);
  }
}

async function type(text) {
  for (const unit of text) {
    const scan = unit.charCodeAt(0);
    sendKeyboard(0, scan, KEYEVENTF_UNICODE);
    sendKeyboard(0, scan, KEYEVENTF_UNICODE | KEYEVENTF_KEYUP);
    await wait(12);
  }
}

async function drag(from, to, button = "left") {
  move(from);
  const [down, up] = buttonFlags(button);
  sendMouse(down);
  try {
    const steps = 16;
    for (let i = 1; i <= steps; i++) {
      move({
        x: from.x + ((to.x - from.x) * i) / steps,
        y: from.y + ((to.y - from.y) * i) / steps,
      });
      await wait(8);
    }
  } finally {
    sendMouse(up);
  }
}

module.exports = {
  click,
  cursor,
  drag,
  mouseDown,
  mouseUp,
  move,
  press,
  scroll,
  type,
};
