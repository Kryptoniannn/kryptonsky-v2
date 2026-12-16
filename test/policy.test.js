const test = require("node:test");
const assert = require("node:assert/strict");
const { describe, needsReview, shouldAsk } = require("../app/policy");

test("clicks, typing, dragging and risky chords need review", () => {
  for (const step of [
    { action: "click" },
    { action: "double_click" },
    { action: "right_click" },
    { action: "type", text: "x" },
    { action: "drag", x: 1, y: 2, x2: 3, y2: 4 },
    { action: "press", text: "ctrl+s" },
    { action: "press", text: "alt+f4" },
  ])
    assert.equal(needsReview(step), true, JSON.stringify(step));
  for (const step of [
    { action: "press", text: "enter" },
    { action: "press", text: "escape" },
    { action: "scroll", dy: 10 },
    { action: "open", app: "calculator" },
    { action: "focus", app: "illustrator" },
    { action: "wait" },
    { action: "label", text: "x" },
  ])
    assert.equal(needsReview(step), false, JSON.stringify(step));
});

test("approval modes ask for the right subset", () => {
  const click = { action: "click" };
  const typed = { action: "type", text: "x" };
  for (const [mode, forClick, forType] of [
    ["all", true, true],
    ["clicks", true, false],
    ["never", false, false],
  ]) {
    assert.equal(shouldAsk(mode, click), forClick, mode);
    assert.equal(shouldAsk(mode, typed), forType, mode);
  }
  assert.equal(shouldAsk("all", { action: "wait" }), false);
});

test("actions are described in plain words", () => {
  assert.match(describe({ action: "click", x: 450, y: 600 }), /Click at 45%, 60%/);
  assert.match(
    describe({ action: "double_click", x: 100, y: 200 }),
    /Double click at 10%, 20%/,
  );
  assert.equal(describe({ action: "press", text: "ctrl+s" }), "Press keys: ctrl+s");
  assert.equal(
    describe({ action: "type", text: "hello" }),
    "Type: hello",
  );
  assert.match(
    describe({ action: "drag", x: 100, y: 100, x2: 300, y2: 400 }),
    /Drag from 10%, 10% to 30%, 40%/,
  );
});
