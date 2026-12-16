const test = require("node:test");
const assert = require("node:assert/strict");
const {
  canonicalChord,
  isSupportedChord,
  parseLocal,
  validateSteps,
} = require("../app/commands");

test("open accepts plain app names and folders, never paths or executables", () => {
  for (const [input, name] of [
    ["open calculator", "calculator"],
    ["open the calculator app", "calculator"],
    ["Open my Downloads folder", "downloads"],
    ["open Adobe Illustrator", "adobe illustrator"],
  ])
    assert.deepEqual(parseLocal(input), { action: "open", app: name }, input);
  for (const input of [
    "open",
    "open C:\\Apps\\Code.exe",
    "open https://example.com",
    "open ../secret",
    "open notepad and type hello",
    "open calc then click",
  ])
    assert.equal(parseLocal(input), null, input);
});

test("chords are normalized and checked against one key table", () => {
  for (const [input, expected] of [
    ["Ctrl+S", "ctrl+s"],
    ["control + shift + t", "ctrl+shift+t"],
    ["cmd+return", "primary+enter"],
    ["win+spacebar", "meta+space"],
    ["option+arrowleft", "alt+left"],
  ])
    assert.equal(canonicalChord(input), expected, input);
  for (const ok of ["f5", "alt+f4", "ctrl+shift+f12", "insert", "shift+insert"])
    assert.equal(isSupportedChord(ok), true, ok);
  for (const bad of ["f13", "shift", "ctrl++a", "a+b", "hyper+a", "__proto__"])
    assert.equal(isSupportedChord(bad), false, bad);
});

test("press, type, label, scroll and hide parse exactly", () => {
  assert.deepEqual(parseLocal("press ctrl+s"), {
    action: "press",
    text: "ctrl+s",
  });
  assert.deepEqual(parseLocal("type Hello, world"), {
    action: "type",
    text: "Hello, world",
  });
  assert.deepEqual(parseLocal("label Look here"), {
    action: "label",
    text: "Look here",
    x: 500,
    y: 400,
  });
  assert.deepEqual(parseLocal("scroll down"), { action: "scroll", dy: 600 });
  assert.deepEqual(parseLocal("scroll up 200"), { action: "scroll", dy: -200 });
  assert.deepEqual(parseLocal("scroll down 99999"), {
    action: "scroll",
    dy: 3000,
  });
  assert.deepEqual(parseLocal("click"), { action: "click" });
  assert.deepEqual(parseLocal("triple click"), { action: "click", count: 3 });
  assert.deepEqual(parseLocal("click 4 times"), { action: "click", count: 4 });
  assert.deepEqual(parseLocal("middle click"), { action: "middle_click" });
  assert.deepEqual(parseLocal("right mouse down"), {
    action: "mouse_down",
    button: "right",
  });
  assert.deepEqual(parseLocal("mouse up"), {
    action: "mouse_up",
    button: "left",
  });
  assert.deepEqual(parseLocal("scroll right 300"), {
    action: "scroll",
    dy: 0,
    dx: 300,
  });
  assert.deepEqual(parseLocal("show numbers"), {
    action: "numbers",
    command: "show",
  });
  assert.deepEqual(parseLocal("hide the numbers"), {
    action: "numbers",
    command: "hide",
  });
  assert.deepEqual(parseLocal("click 3"), {
    action: "numbers",
    command: "click",
    number: 3,
  });
  assert.deepEqual(parseLocal("click number 12"), {
    action: "numbers",
    command: "click",
    number: 12,
  });
  assert.deepEqual(parseLocal("double click"), { action: "double_click" });
  assert.deepEqual(parseLocal("right click"), { action: "right_click" });
  assert.deepEqual(parseLocal("hide"), { action: "hide" });
  assert.deepEqual(parseLocal("show log"), { action: "log" });
  assert.equal(parseLocal("write a poem"), null);
  assert.equal(parseLocal("click and type"), null);
});

test("model steps pass the same shape checks", () => {
  validateSteps([{ action: "wait" }]);
  validateSteps([
    { action: "move", x: 10, y: 20 },
    { action: "click", x: 500, y: 250 },
    { action: "click", x: 500, y: 250, count: 3 },
    { action: "middle_click", x: 10, y: 10 },
    { action: "mouse_down", button: "right" },
    { action: "mouse_up", button: "right" },
    { action: "scroll", dy: 300, x: 100, y: 200 },
    { action: "scroll", dy: 0, dx: 200 },
  ]);
  validateSteps([
    { action: "drag", x: 1, y: 2, x2: 3, y2: 4, button: "middle" },
    { action: "press", text: "alt+f4" },
  ]);
  for (const bad of [
    { action: "click", count: 0 },
    { action: "click", count: 6 },
    { action: "mouse_down", button: "thumb" },
    { action: "scroll", dy: 10, dx: "right" },
  ])
    assert.throws(() => validateSteps([bad]), Error, JSON.stringify(bad));
  for (const bad of [
    [],
    [{ action: "run_shell" }],
    [{ action: "move", x: 2000, y: 0 }],
    [{ action: "press", text: "hyper+a" }],
    [{ action: "open", app: "C:\\Apps\\Code.exe" }],
    [{ action: "drag", x: 1, y: 2 }],
  ])
    assert.throws(() => validateSteps(bad), Error, JSON.stringify(bad));
});
