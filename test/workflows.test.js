const test = require("node:test");
const assert = require("node:assert/strict");
const { compile } = require("../app/workflows");

test("workflow text becomes a list of local steps", () => {
  assert.deepEqual(compile("open calculator; type 2+2 then press enter"), [
    { action: "open", app: "calculator" },
    { action: "type", text: "2+2" },
    { action: "press", text: "enter" },
  ]);
  assert.deepEqual(compile("scroll down 300"), [
    { action: "scroll", dy: 300 },
  ]);
});

test("workflows reject unknown, hiding or oversized sequences", () => {
  for (const bad of ["", "hide", "write a poem", "click and type", "open calculator; hide"])
    assert.throws(() => compile(bad), Error, bad);
  assert.throws(() => compile(Array(21).fill("click").join(";")), /1-20/);
});
