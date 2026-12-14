# Easel

**An open-source web browser built on an infinite canvas.**

Tabs are a list. Work is spatial. Easel replaces the tab strip with a zoomable
canvas where every page is a tile you can place, resize, group and zoom into.
Hundreds of pages can stay "open" because only the ones you are looking at are
actually running.

Not an AI browser. Fast, local-first, private, hackable.

> **Status:** early development. Live web pages on an infinite canvas, link trails, snapshots,
> hibernation and session restore work. Browser basics (downloads, find, permissions) are next.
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
