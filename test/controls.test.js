const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { PassThrough } = require("node:stream");
const {
  cleanName,
  invokeControl,
  listControls,
  normalizeRows,
} = require("../app/controls");

function fakeRun(reply) {
  return (file, args, options, done) => {
    const child = new EventEmitter();
    child.stdin = new PassThrough();
    child.stdin.on("data", () => {});
    setImmediate(() => done(null, JSON.stringify(reply)));
    assert.match(file, /powershell\.exe$/i);
    assert.equal(options.windowsHide, true);
    return child;
  };
}

test("control names are public, short and never secret-looking", () => {
  assert.equal(cleanName("  Save   as  "), "Save as");
  for (const name of [
    "",
    "user@example.com",
    "password field",
    "token: abc",
    "https://example.org",
    "123 456 789",
    "x".repeat(81),
    null,
  ])
    assert.equal(cleanName(name), "", String(name));
});

test("only known roles with real rectangles survive", () => {
  const rows = normalizeRows([
    { name: "Save", role: "button", x: 10, y: 20, w: 80, h: 24 },
    { name: "Tiny", role: "button", x: 10, y: 20, w: 3, h: 24 },
    { name: "Help", role: "hyperlink", x: 10, y: 20, w: 80, h: 24 },
    { name: "Odd", role: "window", x: 10, y: 20, w: 80, h: 24 },
    { name: "Text", role: "button", x: "10", y: 20, w: 80, h: 24 },
    { name: "secret", role: "button", x: 10, y: 20, w: 80, h: 24 },
  ]);
  assert.deepEqual(
    rows.map((row) => [row.name, row.role]),
    [
      ["Save", "button"],
      ["Help", "hyperlink"],
    ],
  );
  assert.deepEqual(normalizeRows("nope"), []);
});

test("listing and invoking map the helper replies", async () => {
  const snapshot = await listControls({
    run: fakeRun({
      window: { x: 100, y: 50, w: 800, h: 600 },
      rows: [{ name: "Save", role: "button", x: 1, y: 2, w: 30, h: 20 }],
    }),
  });
  assert.equal(snapshot.rows.length, 1);
  assert.deepEqual(snapshot.window, { x: 100, y: 50, w: 800, h: 600 });
  assert.deepEqual(
    await invokeControl(1, "Save", { run: fakeRun({ done: true }) }),
    { done: true },
  );
  assert.deepEqual(
    await invokeControl(1, "Save", {
      run: fakeRun({ click: true, x: 5, y: 6 }),
    }),
    { click: true, x: 5, y: 6 },
  );
  await assert.rejects(
    invokeControl(1, "Save", { run: fakeRun({}) }),
    /did not accept/,
  );
});
