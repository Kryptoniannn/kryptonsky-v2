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
        if (error)
          return reject(Error("Could not read the installed app list."));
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

// Bring an already running window to the front. Fixed script; the app name
// travels on stdin only.
const FOCUS_SCRIPT = `
$ErrorActionPreference = 'Stop'
$query = [Console]::In.ReadToEnd().Trim()
if (!$query) { exit 1 }
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class SkyFront {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint attach, uint attachTo, bool on);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
}
'@
$hit = Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and ($_.ProcessName -like "*$query*" -or $_.MainWindowTitle -like "*$query*") } | Select-Object -First 1
if (!$hit) { exit 2 }
$h = $hit.MainWindowHandle
if ([SkyFront]::IsIconic($h)) { [void][SkyFront]::ShowWindow($h, 9) }
[void][SkyFront]::BringWindowToTop($h)
[void][SkyFront]::SetForegroundWindow($h)
if ([SkyFront]::GetForegroundWindow() -ne $h) {
  # Share the input state of the foreground thread so Windows allows the
  # switch, then detach again.
  $fore = [SkyFront]::GetForegroundWindow()
  $forePid = [uint32]0
  $targetPid = [uint32]0
  $foreThread = [SkyFront]::GetWindowThreadProcessId($fore, [ref]$forePid)
  $targetThread = [SkyFront]::GetWindowThreadProcessId($h, [ref]$targetPid)
  [void][SkyFront]::AttachThreadInput($foreThread, $targetThread, $true)
  [void][SkyFront]::SetForegroundWindow($h)
  [void][SkyFront]::AttachThreadInput($foreThread, $targetThread, $false)
}
if ([SkyFront]::GetForegroundWindow() -ne $h) {
  # Windows refuses SetForegroundWindow for a background process. A tap of
  # Alt releases that restriction, then try once more.
  [SkyFront]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero)
  [SkyFront]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
  [void][SkyFront]::SetForegroundWindow($h)
}
if ([SkyFront]::GetForegroundWindow() -ne $h) { exit 3 }
exit 0
`;

function focusApp(name) {
  const query = tidy(name);
  if (!query) return Promise.reject(Error("Unsupported app"));
  if (process.platform !== "win32")
    return Promise.reject(
      Error("Focusing apps is available on Windows in this release."),
    );
  return new Promise((resolve, reject) => {
    const child = execFile(
      path.join(
        process.env.SystemRoot || "C:\\Windows",
        "System32",
        "WindowsPowerShell",
        "v1.0",
        "powershell.exe",
      ),
      ["-NoProfile", "-NonInteractive", "-Command", FOCUS_SCRIPT],
      { windowsHide: true, timeout: 15000 },
      (error) => {
        if (!error) return resolve();
        if (error.code === 2) return reject(Error(name + " is not running."));
        if (error.code === 3)
          return reject(
            Error(
              name +
                " could not be brought to the front. Click its taskbar icon instead.",
            ),
          );
        reject(Error("Could not bring " + name + " to the front."));
      },
    );
    child.stdin.end(query + "\n");
  });
}

async function openApp(name) {
  const query = tidy(name);
  if (FOLDERS.has(query)) {
    const error = await shell.openPath(app.getPath(query));
    if (error) throw Error("Could not open the " + query + " folder.");
    return;
  }
  if (
    !APPS.has(query) &&
    !/^[\p{L}\p{N}][\p{L}\p{N} .&'’+\-()]{1,63}$/u.test(query)
  )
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

module.exports = { chooseApp, focusApp, listStartApps, openApp };
