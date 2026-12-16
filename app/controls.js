// Numbered controls through Windows UI Automation. A fixed PowerShell probe
// runs in its own process; the only input is a small JSON request on stdin,
// and the only output is JSON with public names, roles and rectangles.
const { execFile } = require("node:child_process");
const path = require("node:path");

const SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
$req = ConvertFrom-Json -InputObject ([Console]::In.ReadToEnd())
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class SkyWin {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr h, uint cmd);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern int GetWindowTextLength(IntPtr h);
}
'@
$own = [uint32]$req.pid
$handle = [SkyWin]::GetForegroundWindow()
$guard = 0
while ($handle -ne [IntPtr]::Zero -and $guard -lt 64) {
  $guard++
  $owner = [uint32]0
  [void][SkyWin]::GetWindowThreadProcessId($handle, [ref]$owner)
  if ($owner -ne $own -and [SkyWin]::IsWindowVisible($handle) -and [SkyWin]::GetWindowTextLength($handle) -gt 0) { break }
  $handle = [SkyWin]::GetWindow($handle, 2)
}
if ($handle -eq [IntPtr]::Zero) { exit 2 }
$start = [System.Windows.Automation.AutomationElement]::FromHandle($handle)
$walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
$wanted = @('Button','Hyperlink','MenuItem','TabItem','CheckBox','RadioButton','ComboBox','ListItem','TreeItem','Edit')
$rows = New-Object System.Collections.ArrayList
$elements = New-Object System.Collections.ArrayList
function Visit($node, $depth) {
  if ($depth -gt 24 -or $rows.Count -ge 60) { return }
  $child = $walker.GetFirstChild($node)
  while ($child) {
    if ($rows.Count -ge 60) { return }
    $info = $child.Current
    $type = $info.ControlType.ProgrammaticName.Substring(12)
    $box = $info.BoundingRectangle
    if (($wanted -contains $type) -and $info.IsEnabled -and (-not $info.IsOffscreen) -and $info.Name -and $box.Width -ge 4 -and $box.Height -ge 4) {
      $name = $info.Name
      if ($name.Length -gt 80) { $name = $name.Substring(0, 80) }
      [void]$rows.Add([pscustomobject]@{ name = $name; role = $type.ToLower(); x = [int]$box.X; y = [int]$box.Y; w = [int]$box.Width; h = [int]$box.Height })
      [void]$elements.Add($child)
    }
    Visit $child ($depth + 1)
    $child = $walker.GetNextSibling($child)
  }
}
Visit $start 0
if ($req.op -eq 'list') {
  $box = $start.Current.BoundingRectangle
  $payload = [pscustomobject]@{
    title = $start.Current.Name
    window = [pscustomobject]@{ x = [int]$box.X; y = [int]$box.Y; w = [int]$box.Width; h = [int]$box.Height }
    rows = @($rows)
  }
  ConvertTo-Json -InputObject $payload -Compress -Depth 5
  exit 0
}
if ($req.op -eq 'invoke') {
  $index = [int]$req.index
  if ($index -lt 1 -or $index -gt $rows.Count) { exit 3 }
  $row = $rows[$index - 1]
  if ($req.name -and $row.name -ne $req.name) { exit 4 }
  $element = $elements[$index - 1]
  $pattern = $null
  if ($element.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$pattern)) {
    $pattern.Invoke()
  } elseif ($element.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$pattern)) {
    $pattern.Select()
  } elseif ($element.TryGetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern, [ref]$pattern)) {
    $pattern.Toggle()
  } else {
    ConvertTo-Json -InputObject ([pscustomobject]@{ click = $true; x = $row.x + [int]($row.w / 2); y = $row.y + [int]($row.h / 2) }) -Compress
    exit 0
  }
  ConvertTo-Json -InputObject ([pscustomobject]@{ done = $true }) -Compress
  exit 0
}
exit 1
`;

const roles = new Set([
  "button",
  "hyperlink",
  "menuitem",
  "tabitem",
  "checkbox",
  "radiobutton",
  "combobox",
  "listitem",
  "treeitem",
  "edit",
]);

function cleanName(name) {
  if (typeof name !== "string") return "";
  const text = name.trim().replace(/\s+/g, " ");
  if (!text || text.length > 80) return "";
  // Never surface secrets or contact details as a badge name.
  if (
    /(?:@|:\/\/|\b(?:password|passcode|secret|token|api[ _-]?key|verification code)\b|(?:\d[ -]?){6})/i.test(
      text,
    )
  )
    return "";
  return text;
}

function normalizeRows(value) {
  if (!Array.isArray(value)) return [];
  const rows = [];
  for (const row of value) {
    const name = cleanName(row?.name);
    const role = String(row?.role ?? "").toLowerCase();
    const { x, y, w, h } = row ?? {};
    if (
      !name ||
      !roles.has(role) ||
      ![x, y, w, h].every((n) => Number.isFinite(n)) ||
      w < 4 ||
      h < 4
    )
      continue;
    rows.push({ name, role, x, y, w, h });
    if (rows.length === 60) break;
  }
  return rows;
}

function probe(request, { run = execFile, env = process.env } = {}) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve(value);
    };
    const timer = setTimeout(
      () => finish(Error("Windows did not answer the control check.")),
      8000,
    );
    let child;
    try {
      child = run(
        path.join(
          env.SystemRoot || "C:\\Windows",
          "System32",
          "WindowsPowerShell",
          "v1.0",
          "powershell.exe",
        ),
        ["-NoProfile", "-NonInteractive", "-Mta", "-Command", SCRIPT],
        { windowsHide: true, timeout: 7000, maxBuffer: 1024 * 1024 },
        (error, stdout) => {
          if (error) {
            if (error.code === 3)
              return finish(Error("That number is no longer available."));
            if (error.code === 4)
              return finish(
                Error("That control changed. Show the numbers again."),
              );
            if (error.code === 2)
              return finish(Error("No window is in front to read."));
            return finish(Error("Could not read the controls of this window."));
          }
          try {
            finish(null, JSON.parse(stdout));
          } catch {
            finish(Error("Could not read the controls of this window."));
          }
        },
      );
    } catch {
      return finish(Error("Could not read the controls of this window."));
    }
    child.stdin.on("error", () => {});
    child.stdin.end(JSON.stringify(request));
  });
}

// { window: rect of the front window or null, rows: usable controls }
function normalizeSnapshot(value) {
  const rows = normalizeRows(value?.rows);
  const box = value?.window;
  const window =
    box &&
    [box.x, box.y, box.w, box.h].every((n) => Number.isFinite(n)) &&
    box.w > 0 &&
    box.h > 0
      ? { x: box.x, y: box.y, w: box.w, h: box.h }
      : null;
  const title =
    typeof value?.title === "string" ? value.title.slice(0, 120) : "";
  return { title, window, rows };
}

async function listControls(options) {
  return normalizeSnapshot(
    await probe({ op: "list", pid: process.pid }, options),
  );
}

async function invokeControl(index, name, options) {
  const reply = await probe(
    { op: "invoke", index, name, pid: process.pid },
    options,
  );
  if (reply?.done === true) return { done: true };
  if (
    reply?.click === true &&
    Number.isFinite(reply.x) &&
    Number.isFinite(reply.y)
  )
    return { click: true, x: reply.x, y: reply.y };
  throw Error("That control did not accept the action.");
}

module.exports = {
  cleanName,
  invokeControl,
  listControls,
  normalizeRows,
  normalizeSnapshot,
};
