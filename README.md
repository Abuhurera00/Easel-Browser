# Easel

**An open-source web browser built on an infinite canvas.**

Tabs are a list. Work is spatial. Easel replaces the tab strip with a zoomable
canvas where every page is a tile you can place, resize, group and zoom into.
Hundreds of pages can stay "open" because only the ones you are looking at are
actually running.

Not an AI browser. Fast, local-first, private, hackable.

> **Status:** early development. Live web pages on an infinite canvas, link trails, snapshots,
> hibernation, session restore, find, downloads, permission prompts and a Ctrl+K palette work.
> The first release (v0.1, Windows installer) is next.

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
| Space + drag             | Pan                                         |

> See [PLAN.md](PLAN.md) for the roadmap.

## Platforms

- Windows 10/11 (first target)
- macOS (next)
- Linux (builds in CI)

## Development

Requirements:

- Node.js 22+
- pnpm 11 (`corepack enable` or `npm i -g pnpm`)
- Windows: Visual Studio Build Tools with the "Desktop development with C++" workload (needed later for native modules)

```sh
pnpm install
pnpm dev          # run the app with hot reload
pnpm test         # unit tests
pnpm lint         # ESLint
pnpm typecheck    # TypeScript
pnpm build        # production build
pnpm --filter @easel/desktop smoke   # build and check that the app window loads
pnpm --filter @easel/desktop dist    # build an installer into apps/desktop/release
```

## Repository layout

```
apps/desktop          Electron app (main process, preload, React renderer)
packages/canvas-core  Camera math, hit-testing, layout (pure TypeScript)
docs/adr              Architecture decision records
```

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first.

## License

[Apache-2.0](LICENSE)
