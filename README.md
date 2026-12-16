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
| `click` / `double click` / `right click` | Click at the pointer |
| `scroll down 400` | Scroll under the pointer |
| `type Hello` | Type text into the active app |
| `press ctrl+s` | Send a key chord |
| `label Look here` | Draw a temporary label on screen |
| `hide` | Hide the bar |

## Test

```sh
npm test
```

## License

MIT. See [LICENSE](LICENSE).
