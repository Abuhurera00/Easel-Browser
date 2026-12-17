# Easel

**An open-source web browser built on an infinite canvas.**

Tabs are a list. Work is spatial. Easel replaces the tab strip with a zoomable
canvas where every page is a tile you can place, resize, group and zoom into.
Hundreds of pages can stay "open" because only the ones you are looking at are
actually running.

Not an AI browser. Fast, local-first, private and open source, so anyone can read the code and help improve it.

![Easel: Wikipedia pages as tiles on a canvas joined by link trails, smooth zoom, a tile switched to mobile view, expand and restore, a new space given its colour and icon, Ctrl+K to jump to a tile, then dark mode](docs/media/demo.gif)

> **Status:** v0.2, an early preview. Expect rough edges, and please
> [report what you find](https://github.com/Abuhurera00/Easel-Browser/issues).

## Install

Download the latest version from the
[Releases page](https://github.com/Abuhurera00/Easel-Browser/releases/latest):

| System                | File                            |
| --------------------- | ------------------------------- |
| Windows 10/11         | `Easel-<version>-win-x64.exe`   |
| macOS (Apple Silicon) | `Easel-<version>-mac-arm64.dmg` |
| macOS (Intel)         | `Easel-<version>-mac-x64.dmg`   |
| Linux                 | `Easel-<version>-*.AppImage`    |

The builds are not code-signed yet, so the first launch shows a warning:

- **Windows:** SmartScreen says "Windows protected your PC". Click **More info**, then **Run anyway**.
- **macOS:** right-click Easel in Applications, choose **Open**, then **Open** again.
- **Linux:** `chmod +x Easel-*.AppImage`, then run it.

Windows and Linux update themselves; macOS tells you when a new version is out.
Your boards stay on your computer (in the app's data folder); nothing is sent anywhere.

## Using Easel

- Double-click the canvas (or press N) to add a tile, then type an address or a search.
- Links that open a new window become new tiles, joined to their parent by a trail.
- Drag a tile by its label, resize it from its edges, scroll to pan and Ctrl+scroll to zoom.
- Pages you are not looking at go to sleep and show a snapshot; they wake when you return.
- The rail on the left lists every tile on the board: click one to jump to it.
- Spaces (bottom left) are separate boards, for example one per project. Click + to add one,
  double-click to rename it, right-click to recolour or delete it.
- The theme button (bottom right) switches between System, Light and Dark. Web pages follow it.

## Keyboard shortcuts

Use Cmd instead of Ctrl on macOS. They work while a page has focus too.

| Keys                     | Action                                      |
| ------------------------ | ------------------------------------------- |
| Ctrl+K                   | Search open tiles and history, or go to URL |
| Ctrl+T / N               | New tile                                    |
| Ctrl+W                   | Close tile                                  |
| Ctrl+L                   | Edit the tile's address                     |
| Ctrl+F                   | Find in page                                |
| Alt+Left / Alt+Right     | Back / forward                              |
| Ctrl+R / F5              | Reload                                      |
| F12 / Ctrl+Shift+I       | Developer tools                             |
| Enter / Esc              | Focus the selected tile / leave focus       |
| Ctrl+= / Ctrl+- / Ctrl+0 | Zoom in / out / reset                       |
| Shift+1                  | Fit all tiles                               |
| Ctrl+1 … Ctrl+9          | Switch to space 1 … 9                       |
| Space + drag             | Pan                                         |

> See [PLAN.md](PLAN.md) for the roadmap.

## Platforms

- Windows 10/11 (first target)
- macOS 12+ (Apple Silicon and Intel)
- Linux x64 (AppImage)

## Development

Requirements:

- Node.js 22+
- pnpm 11 (`corepack enable` or `npm i -g pnpm`)

```sh
pnpm install
pnpm dev          # run the app with hot reload
pnpm test         # unit tests
pnpm lint         # ESLint
pnpm typecheck    # TypeScript
pnpm build        # production build
pnpm --filter @easel/desktop smoke   # build and check that the app window loads
pnpm --filter @easel/desktop dist    # build an installer into apps/desktop/release
pnpm --filter @easel/website dev     # run the website locally
```

## Repository layout

```
apps/desktop          Electron app (main process, preload, React renderer)
apps/website          The website (Next.js static export, hosted on Netlify)
packages/canvas-core  Camera math, hit-testing, layout (pure TypeScript)
docs/adr              Architecture decision records
docs/releasing.md     How releases are built and published
```

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first.

## License

[Apache-2.0](LICENSE)
