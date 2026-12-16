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

// The earlier KryptonSky builds kept a Gemini key in preferences.json inside
// the same user-data folder. Carry it over once, still encrypted.
function migrate() {
  const current = load();
  if (current.apiKey) return current;
  try {
    const legacy = JSON.parse(
      fs.readFileSync(path.join(app.getPath("userData"), "preferences.json"), "utf8"),
    );
    const changes = {};
    if (typeof legacy.geminiSecret === "string" && legacy.geminiSecret)
      changes.apiKey = "enc:" + legacy.geminiSecret;
    if (typeof legacy.models?.gemini === "string" && legacy.models.gemini)
      changes.model = legacy.models.gemini;
    if (Object.keys(changes).length) return save(changes);
  } catch {}
  return current;
}

module.exports = { apiKey, load, migrate, model, save, setApiKey };
