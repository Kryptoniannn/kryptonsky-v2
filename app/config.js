// Tiny JSON settings store in the per-user data folder. API keys are
// encrypted with the OS keystore when Electron offers one.
const fs = require("node:fs");
const path = require("node:path");
const { app, safeStorage } = require("electron");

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

function apiKey() {
  const raw = load().apiKey || "";
  if (!raw.startsWith("enc:")) return raw;
  try {
    return safeStorage.decryptString(Buffer.from(raw.slice(4), "base64"));
  } catch {
    return "";
  }
}

function setApiKey(value) {
  const text = String(value ?? "").trim();
  if (!text) return save({ apiKey: "" });
  if (safeStorage.isEncryptionAvailable())
    return save({
      apiKey: "enc:" + safeStorage.encryptString(text).toString("base64"),
    });
  return save({ apiKey: text });
}

const model = () => load().model || "gemini-4-live";

module.exports = { apiKey, load, model, save, setApiKey };
