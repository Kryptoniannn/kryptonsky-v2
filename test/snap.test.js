const test = require("node:test");
const assert = require("node:assert/strict");
const { snapToControl, snapToTitleBar } = require("../app/snap");

const button = {
  name: "Maximize",
  role: "button",
  x: 1316,
  y: 255,
  w: 46,
  h: 30,
};
const pane = { name: "Editor", role: "pane", x: 200, y: 300, w: 1200, h: 700 };
const items = [pane, button];

test("a point inside a control snaps to its smallest owner", () => {
  assert.deepEqual(snapToControl(items, { x: 1330, y: 262 }), {
    x: 1339,
    y: 270,
    name: "Maximize",
  });
  assert.deepEqual(snapToControl(items, { x: 600, y: 500 }), {
    x: 800,
    y: 650,
    name: "Editor",
  });
});

test("a near miss snaps to the nearest rectangle and a far point does not", () => {
  assert.equal(snapToControl(items, { x: 1310, y: 240 })?.name, "Maximize");
  assert.equal(snapToControl(items, { x: 1390, y: 240 })?.name, "Maximize");
  assert.equal(snapToControl(items, { x: 100, y: 100 }), null);
  assert.equal(
    snapToControl(items, { x: 100, y: 100 }, { reach: 500 })?.name,
    "Editor",
  );
});

test("an empty or malformed list snaps nothing", () => {
  assert.equal(snapToControl([], { x: 1, y: 1 }), null);
  assert.equal(snapToControl(null, { x: 1, y: 1 }), null);
  assert.equal(snapToControl(items, null), null);
});

test("caption buttons are found by geometry when the window hides them", () => {
  const window = { x: 200, y: 100, w: 1200, h: 800 };
  const right = 1400;
  // Standard widths: close 46, maximize 46, minimize 46.
  assert.equal(
    snapToTitleBar(window, { x: right - 20, y: 112 })?.name,
    "Close",
  );
  assert.deepEqual(snapToTitleBar(window, { x: right - 70, y: 120 }), {
    x: right - 69,
    y: 116,
    name: "Maximize",
  });
  assert.equal(
    snapToTitleBar(window, { x: right - 115, y: 110 })?.name,
    "Minimize",
  );
  // Outside the strip or the button zone nothing is invented.
  assert.equal(snapToTitleBar(window, { x: right - 70, y: 400 }), null);
  assert.equal(snapToTitleBar(window, { x: 300, y: 112 }), null);
  assert.equal(snapToTitleBar(null, { x: 1, y: 1 }), null);
});
