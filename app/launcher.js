// Opening apps and folders. Fixed launchers for the common ones; any other
// installed app is looked up in the Start menu list and started by the exact
// identifier Windows reports for it - never by a path or a shell string.
const { execFile, spawn } = require("node:child_process");
const { app, shell } = require("electron");
const path = require("node:path");
const { APPS, FOLDERS } = require("./commands");

const FIXED = new Map([
  ["calculator", "calc.exe"],
  ["notepad", "notepad.exe"],
  ["explorer", "explorer.exe"],
  ["paint", "mspaint.exe"],
  ["settings", "ms-settings:"],
  ["browser", "https://www.google.com"],
]);

function startProgram(file, args = []) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { detached: true, stdio: "ignore" });
    child.once("error", () => reject(Error("Could not open " + file + ".")));
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}

function listStartApps() {
  return new Promise((resolve, reject) => {
    execFile(
      path.join(
        process.env.SystemRoot || "C:\\Windows",
        "System32",
        "WindowsPowerShell",
        "v1.0",
        "powershell.exe",
      ),
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "Get-StartApps | ConvertTo-Json -Compress",
      ],
      { windowsHide: true, timeout: 15000, maxBuffer: 8 * 1024 * 1024 },
      (error, stdout) => {
        if (error) return reject(Error("Could not read the installed app list."));
        try {
          const rows = JSON.parse(stdout);
          resolve(Array.isArray(rows) ? rows : rows ? [rows] : []);
        } catch {
          reject(Error("Could not read the installed app list."));
        }
      },
    );
  });
}

const tidy = (name) =>
  String(name ?? "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.app$/, "")
    .replace(/(?:\s+(?:\d{4}|\d+(?:\.\d+)+|\(x64\)|\(x86\)))+\s*$/, "")
    .trim();

// Exact name first, then a name that contains every query word, then a
// query that contains every name word. Two equal candidates mean nothing.
function chooseApp(query, rows) {
  const wanted = tidy(query).split(" ").filter(Boolean);
  if (!wanted.length) return null;
  const usable = rows
    .filter(
      (row) =>
        row &&
        typeof row.AppID === "string" &&
        row.AppID &&
        row.AppID.length <= 512 &&
        !/[\u0000-\u001f\u007f"]/.test(row.AppID),
    )
    .map((row) => ({ row, words: tidy(row.Name).split(" ").filter(Boolean) }))
    .filter(({ words }) => words.length);
  const tests = [
    (words) => words.join(" ") === wanted.join(" "),
    (words) => wanted.every((word) => words.includes(word)),
    (words) => words.every((word) => wanted.includes(word)),
  ];
  for (const test of tests) {
    const hits = usable.filter(({ words }) => test(words));
    if (hits.length === 1) return hits[0].row;
    if (hits.length > 1) return null;
  }
  return null;
}

async function openApp(name) {
  const query = tidy(name);
  if (FOLDERS.has(query)) {
    const error = await shell.openPath(app.getPath(query));
    if (error) throw Error("Could not open the " + query + " folder.");
    return;
  }
  if (!APPS.has(query) && !/^[\p{L}\p{N}][\p{L}\p{N} .&'’+\-()]{1,63}$/u.test(query))
    throw Error("Unsupported app");
  const fixed = FIXED.get(query);
  if (fixed && process.platform === "win32") {
    if (fixed.startsWith("http")) {
      await shell.openExternal(fixed);
      return;
    }
    if (fixed.endsWith(":")) {
      await shell.openExternal(fixed);
      return;
    }
    return startProgram(fixed);
  }
  if (process.platform !== "win32") throw Error("Unsupported app");
  const match = chooseApp(query, await listStartApps());
  if (!match) throw Error("Unsupported app: " + query);
  await startProgram("explorer.exe", ["shell:AppsFolder\\" + match.AppID]);
}

module.exports = { chooseApp, listStartApps, openApp };
