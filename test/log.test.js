const test = require("node:test");
const assert = require("node:assert/strict");
const { formatLine } = require("../app/log");

test("log lines are one JSON object with time, level, message and extra", () => {
  const at = new Date("2026-12-16T10:00:00.000Z");
  const line = formatLine("info", "Opened notepad", { app: "notepad" }, at);
  assert.ok(line.endsWith("\n"));
  assert.deepEqual(JSON.parse(line), {
    at: "2026-12-16T10:00:00.000Z",
    level: "info",
    message: "Opened notepad",
    extra: { app: "notepad" },
  });
  assert.deepEqual(JSON.parse(formatLine("warn", 42, undefined, at)), {
    at: "2026-12-16T10:00:00.000Z",
    level: "warn",
    message: "42",
  });
});
