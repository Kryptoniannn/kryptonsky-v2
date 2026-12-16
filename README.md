# KryptonSky

Control your desktop by voice or text on Windows.

A from-scratch implementation by [Kryptoniannn](https://github.com/Kryptoniannn).
The desktop-agent idea is not unique to this project; this codebase, its
architecture and its wording are this project's own.

## Run

```sh
npm ci
npm start
```

Node.js 22 or newer. Press `Ctrl+Space` to show the bar.

## Built-in commands

Everything below runs locally, with no account and no model:

| Command | Effect |
| --- | --- |
| `open calculator` / `open downloads` | Open an app or a folder |
| `click` / `double click` / `right click` / `middle click` | Click at the pointer |
| `triple click` / `click 4 times` | Multi-click |
| `mouse down` / `right mouse up` | Hold or release a button (left, right or middle) |
| `scroll down 400` / `scroll right 300` | Vertical or horizontal scroll under the pointer |
| `type Hello` | Type text into the active app |
| `press ctrl+s` | Send a key chord |
| `label Look here` | Draw a temporary label on screen |
| `show numbers` / `click 3` / `hide numbers` | Number the front window's controls, then pick one |
| `save workflow NAME: open calculator; type hello` | Save a sequence of built-in commands |
| `run workflow NAME` / `list workflows` / `delete workflow NAME` | Replay or manage workflows |
| `show log` | Open the log file |
| `hide` | Hide the bar |

Sensitive actions (clicks, typing, dragging, most key chords) can ask for approval first. Choose **Ask for every action**, **Ask for clicks only** or **Never ask** in the settings panel (⚙).

## Logs

Every session, tool call, review decision and error is written as one JSON
line per entry to `%APPDATA%\KryptonSky\logs\kryptonsky.log` (rotated at 2 MB).
Type `show log` in the bar to open it. Set `KRYPTONSKY_DEBUG=1` before launch
for per-step detail. No API keys are ever written.

## Test

```sh
npm test
```

## Package

```sh
npm run dist
```

Builds a Windows installer and ZIP with electron-builder.

## License

MIT. See [LICENSE](LICENSE).
