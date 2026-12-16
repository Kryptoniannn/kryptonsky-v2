// One append-only log file per user, rotated at 2 MB. Every entry is a JSON
// line with a time, level and message. Never write API keys or settings here.
const fs = require("node:fs");
const path = require("node:path");
const { app } = require("electron");

const MAX_BYTES = 2 * 1024 * 1024;
let target;

function file() {
  if (!target) {
    const dir = path.join(app.getPath("userData"), "logs");
    fs.mkdirSync(dir, { recursive: true });
    target = path.join(dir, "kryptonsky.log");
  }
  return target;
}

function formatLine(level, message, extra, at = new Date()) {
  const entry = { at: at.toISOString(), level, message: String(message) };
  if (extra !== undefined) entry.extra = extra;
  return JSON.stringify(entry) + "\n";
}

function write(level, message, extra) {
  try {
    const name = file();
    try {
      if (fs.statSync(name).size > MAX_BYTES) fs.renameSync(name, name + ".1");
    } catch {}
    fs.appendFileSync(name, formatLine(level, message, extra));
  } catch {}
}

const info = (message, extra) => write("info", message, extra);
const warn = (message, extra) => write("warn", message, extra);
const error = (message, extra) => write("error", message, extra);
const debug = (message, extra) => {
  if (process.env.KRYPTONSKY_DEBUG) write("debug", message, extra);
};

// The last entries, for a quick look without opening the file.
function tail(count = 50) {
  try {
    const lines = fs.readFileSync(file(), "utf8").trim().split("\n");
    return lines.slice(-count).join("\n");
  } catch {
    return "";
  }
}

module.exports = { debug, error, file, formatLine, info, tail, warn };
