// Tiny JSON settings store in the per-user data folder.
const fs = require("node:fs");
const path = require("node:path");
const { app } = require("electron");

let cache;

function file() {
  return path.join(app.getPath("userData"), "settings.json");
}

function load() {
  if (cache) return cache;
  try {
    cache = JSON.parse(fs.readFileSync(file(), "utf8"));
  } catch {
    cache = {};
  }
  if (!cache || typeof cache !== "object") cache = {};
  return cache;
}

function save(changes) {
  cache = { ...load(), ...changes };
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  fs.writeFileSync(file(), JSON.stringify(cache, null, 2));
  return cache;
}

module.exports = { load, save };
