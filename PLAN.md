# Easel: Project Plan

> Name: **Easel**. License: **Apache-2.0**.
> Open source. Windows first, macOS second, Linux for free.

## 1. Vision

Tabs are a list. Work is spatial. This browser replaces the tab strip with an
infinite, zoomable canvas where every page is a tile you can place, resize,
group and zoom into. Hundreds of "open" pages cost almost nothing because only
what you are looking at is actually alive.

Not an AI browser. Fast, local-first, private, hackable.

## 2. Feature Set

### MVP (v0.1) - "it works for me daily"

- Infinite canvas: pan (space+drag / middle mouse / trackpad), zoom (ctrl+wheel / pinch), zoom-to-fit, zoom-to-tile
- Tiles = web pages: create, move, resize, close, duplicate
- Per-tile address bar, back/forward/reload, favicon + title
- Focus mode: double-click a tile to fill the window, Esc to return to canvas
- Live/snapshot swap: live page when readable, screenshot when zoomed out or offscreen
- Tile hibernation: offscreen tiles unloaded after N seconds, restored on approach
- Multiple canvases ("boards"), sidebar to switch
- Autosave + restore everything on restart (positions, URLs, scroll position, zoom)
- Downloads, basic find-in-page, devtools per tile
- Keyboard: new tile (Ctrl+T), close (Ctrl+W), command palette (Ctrl+K), jump between tiles (Tab / arrows)

### v0.2 - "manageable"

- Groups / frames: draw a frame, drag tiles in, collapse, color, label
- Minimap
- Global search across all tiles on all boards (title, URL, page text snapshot)
- Sticky notes + text labels + arrows on canvas
- Snap / auto-arrange (grid, stack, cluster by domain)
- Open link behavior: new tile placed next to parent, connected by optional link line
- Session/profile isolation per board (separate cookies, e.g. work vs personal)
- History + bookmarks (bookmark = saved tile/frame)

### v0.3 - "daily-driver browser"

- Chrome extension support (subset: ad blockers, password managers)
- Import from Chrome/Edge (bookmarks, open tabs into a new board)
- Export/import board as file (`.board.json` + thumbnails)
- Themes (light/dark/custom), settings UI
- Auto-update, crash reporting (opt-in)

### Later

- Optional end-to-end encrypted sync between devices
- Shared boards (read-only links)
- Plugin API for canvas tools
- macOS build (see section 8)

## 3. Tech Stack Decision

| Layer                                  | Choice                                                      | Why                                                                                                                                                               |
| -------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shell / engine                         | **Electron** (Chromium)                                     | Many live pages in one window via `WebContentsView`, `capturePage()` for snapshots, session partitions, extension support, same engine on Windows + macOS + Linux |
| Language                               | **TypeScript** everywhere                                   | One language for main process + UI, largest contributor pool for an open-source project                                                                           |
| Canvas UI                              | **React** + custom pan/zoom renderer (DOM + CSS transforms) | Full control, no license issues. Avoid tldraw (license)                                                                                                           |
| State                                  | Zustand                                                     | Small, simple                                                                                                                                                     |
| Storage                                | SQLite via `better-sqlite3`                                 | Boards, tiles, history, search index (FTS5)                                                                                                                       |
| Native heavy lifting (optional, later) | **Rust** via `napi-rs`                                      | Search indexing, thumbnail compression, layout algorithms. Rust where it actually helps                                                                           |
| Build                                  | Vite + electron-vite, electron-builder                      | Fast dev loop, installers (NSIS/MSI, DMG)                                                                                                                         |
| Tests                                  | Vitest (unit), Playwright for Electron (e2e)                |                                                                                                                                                                   |
| Lint/format                            | ESLint + Prettier, TypeScript strict                        |                                                                                                                                                                   |

### Why not Tauri (Rust) for v1

- Multiple webviews in one window still unstable in Tauri v2; that is the core feature.
- Tauri uses WebView2 on Windows but WKWebView on macOS: two engines, two sets of bugs, no extensions.
- Rust does not make web pages faster; Chromium does the heavy work either way.
- Revisit later if app size / memory becomes the main complaint. Canvas UI (React/TS) would carry over.

## 4. Architecture

```
+--------------------------------------------------------------+
|  BrowserWindow                                               |
|  +--------------------------------------------------------+  |
|  | Renderer: Canvas UI (React)                            |  |
|  |  - camera (x, y, zoom), tiles, frames, notes           |  |
|  |  - draws tile chrome + snapshots (<img>)               |  |
|  +--------------------------------------------------------+  |
|  WebContentsView x N (live pages, positioned on top)        |
+--------------------------------------------------------------+
        ^  IPC (typed, contextBridge)  v
+--------------------------------------------------------------+
| Main process                                                 |
|  TileManager   - create/destroy/hibernate WebContentsViews   |
|  ViewSync      - map canvas rect -> screen bounds per frame  |
|  SnapshotSvc   - capturePage(), cache to disk (webp)         |
|  Store         - SQLite (boards, tiles, history, FTS)        |
|  SessionMgr    - partitions per board/profile                |
|  Downloads, Permissions, Menus, AutoUpdate                   |
+--------------------------------------------------------------+
```

### Core technical problem: live pages on a zoomable canvas

Live pages are native views, not DOM elements. They cannot be CSS-scaled or
rotated, and they always draw above the canvas.

Strategy (tile render states):

1. **Live** - tile on screen and zoom >= ~0.6: real `WebContentsView`, bounds synced to canvas rect, page zoom set via `webContents.setZoomFactor` to match.
2. **Snapshot** - zoomed out, or during fast pan/zoom: hide view, show last `capturePage()` image in the DOM (scales smoothly).
3. **Hibernated** - offscreen for N seconds: destroy view, keep URL + scroll + snapshot. Recreate on approach.
4. **Overlap rule** - native views cannot sit under DOM. While dragging or when tiles overlap, non-top tiles drop to snapshot.

Budget: max K live views at once (default 6-8, configurable). LRU eviction.
This is what fixes "too many tabs": 200 tiles open, ~8 processes alive.

### Data model (SQLite)

- `boards(id, name, camera_json, partition, created_at, updated_at)`
- `tiles(id, board_id, url, title, favicon, x, y, w, h, z, page_zoom, scroll_json, snapshot_path, frame_id, last_active_at)`
- `frames(id, board_id, label, color, x, y, w, h, collapsed)`
- `notes(id, board_id, text, x, y, w, h)`
- `edges(id, board_id, from_tile, to_tile)`
- `history(id, url, title, visited_at)` + `page_text_fts` (FTS5)

## 5. Repo Layout

```
/apps/desktop
  /src/main        # Electron main: TileManager, ViewSync, Store, ...
  /src/preload     # contextBridge, typed IPC
  /src/renderer    # React canvas UI
  /src/shared      # IPC contracts, types
/packages
  /canvas-core     # camera math, hit-testing, layout (pure TS, unit tested)
  /native          # (later) Rust napi-rs module
/docs              # architecture, contributing, ADRs
.github/           # CI, issue/PR templates
```

pnpm workspaces monorepo.

## 6. Milestones

| #   | Goal           | Done when                                                                                         |
| --- | -------------- | ------------------------------------------------------------------------------------------------- |
| M0  | Repo scaffold  | Electron + React + TS window opens, CI builds on Windows                                          |
| M1  | Canvas engine  | Pan/zoom/select/drag/resize empty rectangles at 60fps, unit tests for camera math                 |
| M2  | One live tile  | WebContentsView follows a tile through pan/zoom, address bar works                                |
| M3  | Many tiles     | Live/snapshot/hibernate states, live-view budget, focus mode                                      |
| M4  | Persistence    | Boards + tiles saved to SQLite, full restore on restart                                           |
| M5  | Browser basics | Downloads, find, devtools, context menu, permissions prompts, keyboard shortcuts, command palette |
| M6  | v0.1 release   | Signed-ish Windows installer, README with GIF, GitHub release                                     |
| M7  | v0.2 features  | Frames, minimap, search, notes, auto-arrange, per-board sessions                                  |
| M8  | macOS          | DMG build, trackpad gestures tuned, notarization                                                  |

## 7. Open-Source Setup

- License: **Apache-2.0** (patent grant, contributor-friendly).
- `README.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`
- Issue templates (bug / feature), PR template, `good first issue` labels
- GitHub Actions: lint + typecheck + test + build on Windows/macOS/Linux
- Conventional commits, semantic versioning, changesets for changelog
- Architecture Decision Records in `/docs/adr` (first ADR: "Electron over Tauri")

### Originality guardrails

- All code, names, icons, copy and design written from scratch.
- No decompiled or copied code/assets from any other product.
- No references to other products in code, docs, branding or commit messages.
- Own name, own logo, own visual identity.

## 8. macOS Port (after Windows v0.1)

- Same Electron codebase; mostly packaging + input work.
- Tune trackpad: two-finger pan, pinch zoom (`gesturestart` / wheel with ctrlKey).
- Native menu bar, Cmd shortcuts mapping (`CmdOrCtrl`).
- Code signing + notarization (needs Apple Developer account, $99/yr).
- Universal build (arm64 + x64).

## 9. Prerequisites

- Windows 10/11, Node.js 22 LTS, pnpm, Git, VS Code
- Visual Studio Build Tools (C++ workload) for native modules (`better-sqlite3`, later napi-rs)
- Rust toolchain (only when `/packages/native` starts)

## 10. Risks

| Risk                               | Mitigation                                                  |
| ---------------------------------- | ----------------------------------------------------------- |
| View/canvas sync jitter during pan | Snapshot during motion, live only when camera idle (~100ms) |
| Memory with many tiles             | Live-view budget + hibernation + snapshot cache on disk     |
| Overlapping native views           | Top tile live, others snapshot                              |
| Chromium security updates          | Track Electron stable, auto-update from M6                  |
| Extension support gaps             | Scope to Electron-supported APIs, document limits           |
| Scope creep                        | Ship M0-M6 before any v0.2 feature                          |

## 11. Next Steps

1. ~~Pick name + license~~ (Easel, Apache-2.0).
2. ~~Scaffold M0~~ (done 2026-12-14).
3. ~~M1 canvas engine~~ (done 2026-12-14): select, move, resize, box select, pan/zoom, keyboard shortcuts, unit + e2e tests.
4. M2: one live web page in a tile (`WebContentsView` following the canvas).
