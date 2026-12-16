# Changelog

All notable changes to Easel are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.2.0] - 2026-12-16

A new look, and tiles that can show a site's phone layout.

### Added

- Desktop and mobile view per tile: desktop pages lay out at laptop width and scale into the
  tile; mobile tiles are phone-shaped and sites see a phone.
- Expand a tile to fill the window and restore it in place (Enter, or the button on the tile).
  Escape restores it, unless the page uses Escape itself, for example to close its own dialog.
- Links dragged out of a page onto the canvas open as new tiles where they are dropped.
- Each space has its own mark: a line icon on a tile in the space's colour. Right-click a
  space to pick its colour and one of 24 icons, rename it or delete it.
- Hover a tab in the tab column or a space to close it with its ×; middle-click closes a tab.

### Changed

- Redesign: the canvas fills the window and the controls float over it, with spaces at the
  top, tabs on the left, zoom at the bottom left and search, downloads and theme at the bottom
  right. Window buttons sit on the canvas.
- Zoom glides smoothly with the wheel and the buttons.
- Deleting a space asks in Easel's own dialog instead of a system message box.
- New tiles, zoom to fit and jumping to a tile keep tiles clear of the floating controls.
- New tiles are larger (800 × 560).

### Fixed

- Scrolling while the camera is still gliding (zoom to fit, leaving focus) is no longer undone.
- Pages no longer drift off their tiles when an address field near the window edge takes focus.

## [0.1.0] - 2026-12-15

First public preview. Windows is the main target; macOS and Linux builds are provided too.

### Added

- Infinite canvas: pan, zoom, select, box-select, move and resize tiles.
- Live web pages inside tiles, following the canvas as it pans and zooms.
- Links that open a new window become child tiles, joined to their parent by a trail.
- Snapshots of each page, shown when a page is covered, far away or asleep.
- Hibernation: pages out of view for a while are unloaded and wake up when you come back.
- Focus mode (Enter) to fill the window with one tile.
- The board is saved automatically and restored on restart: tiles, trails, camera,
  snapshots, scroll positions and window size.
- Find in page, back/forward/reload, keyboard shortcuts that also work inside pages.
- Ctrl+K palette to jump to an open tile, reopen something from history or go to an address.
- Permission prompts for camera, microphone, notifications and location, remembered per site.
- Downloads panel, developer tools per tile and a right-click menu.
- Automatic updates on Windows and Linux (AppImage); macOS shows when a new version exists.
- Back/forward history and the downloads list are kept when a tile sleeps and across restarts.
- Spaces: separate boards you can add, rename, recolour, delete and switch with Ctrl+1 … 9.
- A tile rail on the left that lists every tile and jumps to it.
- Dark mode, with a System / Light / Dark switch that web pages follow too.
- Trails end in an arrow and draw in when a tile is opened.
- Quiet hover and press feedback; animations are off when the system asks for reduced motion.

[Unreleased]: https://github.com/Abuhurera00/Easel-Browser/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/Abuhurera00/Easel-Browser/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/Abuhurera00/Easel-Browser/releases/tag/v0.1.0
