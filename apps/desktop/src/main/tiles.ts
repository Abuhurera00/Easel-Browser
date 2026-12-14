import { BrowserWindow, WebContentsView, session as electronSession, shell } from 'electron';
import {
  IpcChannel,
  type OpenTileRequest,
  type TileLayout,
  type TilePageState,
  type TileSnapshot,
  type ViewBounds,
  type ZoomDirection,
} from '../shared/ipc';
import { isAllowedTileUrl } from '../shared/url';

/** Session shared by all tiles for now. Per-space sessions come later. */
const TILE_PARTITION = 'persist:easel-tiles';

/** Chromium's page zoom limits. Below the minimum the tile is hidden (snapshots come in M3). */
export const MIN_PAGE_ZOOM = 0.25;
export const MAX_PAGE_ZOOM = 5;

/** What the tile manager needs from storage. */
export interface TileStorage {
  /** Store a JPEG snapshot; returns the URL the UI should show. */
  saveSnapshot(id: string, jpeg: Buffer): string | undefined;
  getScroll(id: string): { x: number; y: number } | undefined;
  setScroll(id: string, scroll: { x: number; y: number }): void;
}

/** Scroll positions of visible pages are recorded this often. */
const SCROLL_INTERVAL_MS = 2_000;

/** Snapshots are refreshed this often while a page is on screen. */
const SNAPSHOT_INTERVAL_MS = 5_000;
/** Snapshots wider than this are scaled down. */
const SNAPSHOT_MAX_WIDTH = 1280;

interface TileEntry {
  view: WebContentsView;
  bounds: ViewBounds | null;
  zoomFactor: number;
  cornerRadius: number;
  visible: boolean;
  lastSnapshotAt: number;
  capturing: boolean;
}

function sameBounds(a: ViewBounds | null, b: ViewBounds): boolean {
  return a !== null && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

let sessionConfigured = false;

function tileSession(): Electron.Session {
  const tiles = electronSession.fromPartition(TILE_PARTITION);
  if (!sessionConfigured) {
    sessionConfigured = true;
    // Deny every permission (camera, notifications, geolocation, ...) until prompts exist (M5).
    tiles.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    tiles.setPermissionCheckHandler(() => false);
  }
  return tiles;
}

/**
 * Owns one WebContentsView per live tile and keeps it aligned with the canvas.
 */
export class TileManager {
  private readonly tiles = new Map<string, TileEntry>();
  private order: string[] = [];

  private readonly snapshotTimer: NodeJS.Timeout;
  private readonly scrollTimer: NodeJS.Timeout;

  constructor(
    private readonly window: BrowserWindow,
    private readonly storage: TileStorage,
  ) {
    this.snapshotTimer = setInterval(() => this.refreshSnapshots(), SNAPSHOT_INTERVAL_MS);
    this.scrollTimer = setInterval(() => this.recordScrolls(), SCROLL_INTERVAL_MS);
  }

  dispose(): void {
    clearInterval(this.snapshotTimer);
    clearInterval(this.scrollTimer);
    this.destroyAll();
  }

  has(id: string): boolean {
    return this.tiles.has(id);
  }

  create(id: string, url: string): void {
    if (this.tiles.has(id)) {
      this.navigate(id, url);
      return;
    }
    const view = new WebContentsView({
      webPreferences: {
        session: tileSession(),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webviewTag: false,
        safeDialogs: true,
      },
    });
    view.setVisible(false);
    view.setBackgroundColor('#ffffff');
    this.window.contentView.addChildView(view);
    this.tiles.set(id, {
      view,
      bounds: null,
      zoomFactor: 1,
      cornerRadius: 0,
      visible: false,
      lastSnapshotAt: 0,
      capturing: false,
    });
    this.order.push(id);
    this.wire(id, view);
    this.navigate(id, url);
  }

  destroy(id: string): void {
    const entry = this.tiles.get(id);
    if (!entry) return;
    this.tiles.delete(id);
    this.order = this.order.filter((other) => other !== id);
    this.window.contentView.removeChildView(entry.view);
    entry.view.webContents.close();
  }

  destroyAll(): void {
    for (const id of [...this.tiles.keys()]) this.destroy(id);
  }

  navigate(id: string, url: string): void {
    const entry = this.tiles.get(id);
    if (!entry || !isAllowedTileUrl(url)) return;
    void entry.view.webContents.loadURL(url).catch(() => {
      // Load failures surface through did-fail-load; nothing else to do here.
    });
  }

  goBack(id: string): void {
    const history = this.tiles.get(id)?.view.webContents.navigationHistory;
    if (history?.canGoBack()) history.goBack();
  }

  goForward(id: string): void {
    const history = this.tiles.get(id)?.view.webContents.navigationHistory;
    if (history?.canGoForward()) history.goForward();
  }

  reload(id: string): void {
    this.tiles.get(id)?.view.webContents.reload();
  }

  layout(layouts: readonly TileLayout[]): void {
    for (const layout of layouts) {
      const entry = this.tiles.get(layout.id);
      if (!entry) continue;

      const visible = layout.visible && layout.bounds.width >= 1 && layout.bounds.height >= 1;
      if (visible) {
        const bounds = {
          x: Math.round(layout.bounds.x),
          y: Math.round(layout.bounds.y),
          width: Math.max(1, Math.round(layout.bounds.width)),
          height: Math.max(1, Math.round(layout.bounds.height)),
        };
        if (!sameBounds(entry.bounds, bounds)) {
          entry.view.setBounds(bounds);
          entry.bounds = bounds;
        }
        const zoomFactor = Math.min(MAX_PAGE_ZOOM, Math.max(MIN_PAGE_ZOOM, layout.zoomFactor));
        if (Math.abs(zoomFactor - entry.zoomFactor) > 1e-4) {
          entry.view.webContents.setZoomFactor(zoomFactor);
          entry.zoomFactor = zoomFactor;
        }
        const radius = Math.max(0, Math.round(layout.cornerRadius));
        if (radius !== entry.cornerRadius) {
          entry.view.setBorderRadius(radius);
          entry.cornerRadius = radius;
        }
      }
      if (visible !== entry.visible) {
        // Grab the last frame and scroll position before the page disappears.
        if (!visible) {
          this.captureSnapshot(layout.id);
          this.recordScroll(layout.id);
        }
        entry.view.setVisible(visible);
        entry.visible = visible;
      }
    }

    // Keep native stacking order in line with the canvas draw order.
    const nextOrder = layouts.map((layout) => layout.id).filter((id) => this.tiles.has(id));
    const changed =
      nextOrder.length !== this.order.length || nextOrder.some((id, i) => id !== this.order[i]);
    if (changed) {
      for (const id of nextOrder) {
        const entry = this.tiles.get(id);
        // Re-adding an existing child moves it to the top.
        if (entry) this.window.contentView.addChildView(entry.view);
      }
      this.order = nextOrder;
    }
  }

  private refreshSnapshots(): void {
    const now = Date.now();
    for (const [id, entry] of this.tiles) {
      if (
        entry.visible &&
        !entry.view.webContents.isLoading() &&
        now - entry.lastSnapshotAt >= SNAPSHOT_INTERVAL_MS
      ) {
        this.captureSnapshot(id);
      }
    }
  }

  private captureSnapshot(id: string): void {
    const entry = this.tiles.get(id);
    if (!entry || entry.capturing || !entry.visible || entry.view.webContents.isDestroyed()) return;
    entry.capturing = true;
    entry.view.webContents
      .capturePage()
      .then((image) => {
        if (image.isEmpty() || !this.tiles.has(id)) return;
        const { width } = image.getSize();
        const scaled =
          width > SNAPSHOT_MAX_WIDTH ? image.resize({ width: SNAPSHOT_MAX_WIDTH }) : image;
        const url = this.storage.saveSnapshot(id, scaled.toJPEG(75));
        if (!url) return;
        const snapshot: TileSnapshot = { id, url };
        entry.lastSnapshotAt = Date.now();
        this.send(IpcChannel.tileSnapshot, snapshot);
      })
      .catch(() => undefined)
      .finally(() => {
        entry.capturing = false;
      });
  }

  private recordScrolls(): void {
    for (const [id, entry] of this.tiles) {
      if (entry.visible && !entry.view.webContents.isLoading()) this.recordScroll(id);
    }
  }

  /** Remember where the page is scrolled, so it comes back there after a restart or wake-up. */
  private recordScroll(id: string): void {
    const contents = this.tiles.get(id)?.view.webContents;
    if (!contents || contents.isDestroyed()) return;
    contents
      .executeJavaScript('[window.scrollX, window.scrollY]')
      .then((value: unknown) => {
        if (
          Array.isArray(value) &&
          value.length === 2 &&
          value.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0)
        ) {
          this.storage.setScroll(id, { x: value[0] as number, y: value[1] as number });
        }
      })
      .catch(() => undefined);
  }

  private restoreScroll(id: string): void {
    const contents = this.tiles.get(id)?.view.webContents;
    const scroll = this.storage.getScroll(id);
    if (!contents || !scroll || (scroll.x === 0 && scroll.y === 0)) return;
    const x = Math.round(scroll.x);
    const y = Math.round(scroll.y);
    contents.executeJavaScript(`window.scrollTo(${x}, ${y})`).catch(() => undefined);
  }

  private send(channel: string, payload: unknown): void {
    if (!this.window.isDestroyed()) this.window.webContents.send(channel, payload);
  }

  private pushState(id: string): void {
    const entry = this.tiles.get(id);
    if (!entry) return;
    const contents = entry.view.webContents;
    const state: TilePageState = {
      id,
      url: contents.getURL(),
      title: contents.getTitle(),
      faviconUrl: this.favicons.get(id) ?? null,
      loading: contents.isLoading(),
      canGoBack: contents.navigationHistory.canGoBack(),
      canGoForward: contents.navigationHistory.canGoForward(),
    };
    this.send(IpcChannel.tileState, state);
  }

  private readonly favicons = new Map<string, string>();

  private wire(id: string, view: WebContentsView): void {
    const contents = view.webContents;
    const push = () => this.pushState(id);

    contents.on('did-start-loading', push);
    contents.once('did-finish-load', () => this.restoreScroll(id));
    contents.on('did-stop-loading', () => {
      push();
      // Give the page a moment to paint, then take a fresh snapshot.
      setTimeout(() => this.captureSnapshot(id), 600);
    });
    contents.on('did-navigate', push);
    contents.on('did-navigate-in-page', push);
    contents.on('page-title-updated', push);
    contents.on('did-fail-load', push);
    contents.on('page-favicon-updated', (_event, favicons) => {
      const icon = favicons.find((candidate) => /^https?:/.test(candidate));
      if (icon) this.favicons.set(id, icon);
      else this.favicons.delete(id);
      push();
    });
    contents.on('did-start-navigation', (details) => {
      if (details.isMainFrame && !details.isSameDocument) this.favicons.delete(id);
    });

    // Only web URLs may load in a tile.
    contents.on('will-navigate', (event) => {
      if (!isAllowedTileUrl(event.url)) event.preventDefault();
    });
    contents.on('will-redirect', (event) => {
      if (!isAllowedTileUrl(event.url)) event.preventDefault();
    });

    // Links that want a new window become new tiles next to this one.
    contents.setWindowOpenHandler(({ url }) => {
      if (isAllowedTileUrl(url) && url !== 'about:blank') {
        const request: OpenTileRequest = { parentId: id, url };
        this.send(IpcChannel.tileOpenRequest, request);
      } else if (/^mailto:/i.test(url)) {
        void shell.openExternal(url);
      }
      return { action: 'deny' };
    });

    contents.on('focus', () => this.send(IpcChannel.tileFocused, id));

    // Page zoom follows the canvas. Ctrl+wheel / pinch over a page zooms the canvas instead.
    contents.setVisualZoomLevelLimits(1, 1).catch(() => undefined);
    contents.on('zoom-changed', (_event, direction: ZoomDirection) => {
      this.send(IpcChannel.canvasZoomRequest, direction);
    });

    contents.on('render-process-gone', push);
  }
}
