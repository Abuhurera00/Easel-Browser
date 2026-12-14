# ADR 0001: Electron + TypeScript for the desktop shell

- Status: accepted
- Date: 2026-12-14

## Context

Easel shows many live web pages at once, positioned on a zoomable canvas inside one window.
It ships on Windows first, then macOS and Linux. It is open source and wants many contributors.

Options considered: Electron (Chromium), Tauri v2 (system webview: WebView2 on Windows,
WKWebView on macOS), Wails (Go), a custom Rust shell around CEF or Servo.

## Decision

Use Electron with TypeScript for the main process and React for the canvas UI.
Rust may be added later as a native module (napi-rs) for CPU-heavy work such as
search indexing.

## Reasons

- Electron's `WebContentsView` supports many live pages in one window today.
  Multi-webview support in Tauri v2 is still unstable, and it is our core feature.
- One engine (Chromium) on every platform. Tauri would mean WebView2 on Windows and
  WKWebView on macOS, with different bugs and no extension support on macOS.
- `capturePage()`, session partitions and Chrome extension support are built in.
- The language of the shell does not change page performance; the engine does the work.
- TypeScript has the largest contributor pool.

## Consequences

- Bigger installer (~100 MB) and higher base memory than a system-webview app.
  Mitigated by limiting live pages and hibernating offscreen tiles.
- We must keep up with Electron releases for Chromium security fixes.
- The canvas UI stays portable if we revisit the shell later.
