import {
  BrowserWindow,
  clipboard,
  Menu,
  View,
  WebContentsView,
  session as electronSession,
  shell,
  type ContextMenuParams,
  type MenuItemConstructorOptions,
  type WebContents,
} from 'electron';
import {
  IpcChannel,
  type OpenTileRequest,
  type TileLayout,
  type TilePageState,
  type TileSnapshot,
  type ViewBounds,
  type ZoomDirection,
  type FindResult,
  type ShortcutEvent,
} from '../shared/ipc';
import { matchShortcut, type ShortcutAction } from '../shared/shortcuts';
import { DEFAULT_SEARCH_URL, isAllowedTileUrl } from '../shared/url';
import { sanitizeHistory, type TileHistory } from '../shared/tab-history';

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
  addVisit(url: string, title: string): void;
  setVisitTitle(url: string, title: string): void;
  getHistory(id: string): TileHistory | undefined;
  setHistory(id: string, history: TileHistory): void;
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
  historyTimer?: NodeJS.Timeout | undefined;
}

function sameBounds(a: ViewBounds | null, b: ViewBounds): boolean {
  return a !== null && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

/** The session all tile pages share. Permissions and downloads are attached in main/index.ts. */
export function tileSession(): Electron.Session {
  return electronSession.fromPartition(TILE_PARTITION);
}

/** Shortcuts the main process handles itself; the rest are forwarded to the shell UI. */
const LOCAL_ACTIONS = new Set<ShortcutAction>(['devtools', 'reload', 'back', 'forward']);

function truncate(text: string, max: number): string {
  const single = text.replace(/\s+/g, ' ').trim();
  return single.length > max ? `${single.slice(0, max - 1)}…` : single;
}

/**
 * Owns one WebContentsView per live tile and keeps it aligned with the canvas.
 */
export class TileManager {
  private readonly tiles = new Map<string, TileEntry>();
  private order: string[] = [];

  private readonly snapshotTimer: NodeJS.Timeout;
  private readonly scrollTimer: NodeJS.Timeout;

  /** Clipping container for every page view (see setArea). */
  private readonly layer: View;

  constructor(
    private readonly window: BrowserWindow,
    private readonly storage: TileStorage,
  ) {
    this.layer = new View();
    this.window.contentView.addChildView(this.layer);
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

  /**
   * Where the canvas is in the window. Page views live inside a layer of this size, which clips
   * them, so pages never cover the shell UI around the canvas (bottom bar, side panels).
   */
  setArea(area: ViewBounds): void {
    this.layer.setBounds({
      x: Math.round(area.x),
      y: Math.round(area.y),
      width: Math.max(0, Math.round(area.width)),
      height: Math.max(0, Math.round(area.height)),
    });
  }

  /** Which tile a page belongs to. */
  idOf(contents: WebContents): string | undefined {
    for (const [id, entry] of this.tiles) {
      if (entry.view.webContents === contents) return id;
    }
    return undefined;
  }

  find(id: string, text: string, options: { forward: boolean; findNext: boolean }): void {
    const contents = this.tiles.get(id)?.view.webContents;
    if (!contents) return;
    if (text === '') {
      contents.stopFindInPage('clearSelection');
      this.send(IpcChannel.tileFindResult, { id, activeMatch: 0, matches: 0 } satisfies FindResult);
      return;
    }
    contents.findInPage(text.slice(0, 1000), options);
  }

  stopFind(id: string): void {
    this.tiles.get(id)?.view.webContents.stopFindInPage('keepSelection');
  }

  toggleDevtools(id: string): void {
    const contents = this.tiles.get(id)?.view.webContents;
    if (!contents) return;
    if (contents.isDevToolsOpened()) contents.closeDevTools();
    else contents.openDevTools({ mode: 'detach' });
  }

  focusPage(id: string): void {
    this.tiles.get(id)?.view.webContents.focus();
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
    this.layer.addChildView(view);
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

    // A tile that slept or was restored from disk gets its back/forward list back.
    const saved = this.storage.getHistory(id);
    if (saved && saved.entries[saved.index]?.url === url) {
      view.webContents.navigationHistory.restore(saved).catch(() => this.navigate(id, url));
    } else {
      this.navigate(id, url);
    }
  }

  destroy(id: string): void {
    const entry = this.tiles.get(id);
    if (!entry) return;
    clearTimeout(entry.historyTimer);
    this.saveHistory(id, entry);
    this.tiles.delete(id);
    this.order = this.order.filter((other) => other !== id);
    this.layer.removeChildView(entry.view);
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
      // Zoom is applied even while hidden: it takes the page a frame or two to re-render at a
      // new zoom, so doing it early means the page is already right when it is shown again.
      const zoomFactor = Math.min(MAX_PAGE_ZOOM, Math.max(MIN_PAGE_ZOOM, layout.zoomFactor));
      if (Math.abs(zoomFactor - entry.zoomFactor) > 1e-4) {
        entry.view.webContents.setZoomFactor(zoomFactor);
        entry.zoomFactor = zoomFactor;
      }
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
        if (entry) this.layer.addChildView(entry.view);
      }
      this.order = nextOrder;
    }
  }

  /** Ask the shell to open `url` in a new tile next to `parentId`. */
  private openInNewTile(parentId: string, url: string): void {
    if (!isAllowedTileUrl(url) || url === 'about:blank') return;
    const request: OpenTileRequest = { parentId, url };
    this.send(IpcChannel.tileOpenRequest, request);
  }

  private showContextMenu(id: string, contents: WebContents, params: ContextMenuParams): void {
    const items: MenuItemConstructorOptions[] = [];
    const section = (entries: MenuItemConstructorOptions[]) => {
      if (entries.length === 0) return;
      if (items.length > 0) items.push({ type: 'separator' });
      items.push(...entries);
    };

    if (params.linkURL && isAllowedTileUrl(params.linkURL)) {
      section([
        { label: 'Open link in new tile', click: () => this.openInNewTile(id, params.linkURL) },
        { label: 'Copy link address', click: () => clipboard.writeText(params.linkURL) },
      ]);
    }
    if (params.mediaType === 'image' && params.srcURL) {
      section([
        ...(isAllowedTileUrl(params.srcURL)
          ? [
              {
                label: 'Open image in new tile',
                click: () => this.openInNewTile(id, params.srcURL),
              },
            ]
          : []),
        { label: 'Copy image', click: () => contents.copyImageAt(params.x, params.y) },
        { label: 'Copy image address', click: () => clipboard.writeText(params.srcURL) },
      ]);
    }
    if (params.isEditable) {
      section([
        { role: 'undo', enabled: params.editFlags.canUndo },
        { role: 'redo', enabled: params.editFlags.canRedo },
        { type: 'separator' },
        { role: 'cut', enabled: params.editFlags.canCut },
        { role: 'copy', enabled: params.editFlags.canCopy },
        { role: 'paste', enabled: params.editFlags.canPaste },
        { role: 'selectAll' },
      ]);
    } else if (params.selectionText.trim()) {
      const text = params.selectionText.trim();
      section([
        { role: 'copy' },
        {
          label: `Search for “${truncate(text, 30)}”`,
          click: () =>
            this.openInNewTile(id, DEFAULT_SEARCH_URL + encodeURIComponent(text.slice(0, 500))),
        },
      ]);
    }
    const history = contents.navigationHistory;
    section([
      { label: 'Back', enabled: history.canGoBack(), click: () => history.goBack() },
      { label: 'Forward', enabled: history.canGoForward(), click: () => history.goForward() },
      { label: 'Reload', click: () => contents.reload() },
    ]);
    section([{ label: 'Inspect', click: () => contents.inspectElement(params.x, params.y) }]);

    Menu.buildFromTemplate(items).popup({ window: this.window });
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

  private scheduleHistorySave(id: string): void {
    const entry = this.tiles.get(id);
    if (!entry) return;
    clearTimeout(entry.historyTimer);
    entry.historyTimer = setTimeout(() => this.saveHistory(id, entry), 500);
  }

  private saveHistory(id: string, entry: TileEntry): void {
    const contents = entry.view.webContents;
    if (contents.isDestroyed()) return;
    const history = contents.navigationHistory;
    // Only addresses and titles: Chromium's page state can contain text typed into forms.
    const clean = sanitizeHistory({
      entries: history.getAllEntries().map(({ url, title }) => ({ url, title })),
      index: history.getActiveIndex(),
    });
    if (clean) this.storage.setHistory(id, clean);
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
    for (const event of ['did-navigate', 'did-navigate-in-page', 'page-title-updated'] as const) {
      contents.on(event as 'did-navigate', () => this.scheduleHistorySave(id));
    }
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
        this.openInNewTile(id, url);
      } else if (/^mailto:/i.test(url)) {
        void shell.openExternal(url);
      }
      return { action: 'deny' };
    });

    // Clicking into a page selects its tile. Only real clicks count: a page that focuses itself
    // while loading must not reorder the board.
    contents.on('before-mouse-event', (_event, mouse) => {
      if (mouse.type === 'mouseDown') this.send(IpcChannel.tileFocused, id);
    });

    // Page zoom follows the canvas. Ctrl+wheel / pinch over a page zooms the canvas instead.
    contents.setVisualZoomLevelLimits(1, 1).catch(() => undefined);
    contents.on('zoom-changed', (_event, direction: ZoomDirection) => {
      this.send(IpcChannel.canvasZoomRequest, direction);
    });

    contents.on('render-process-gone', push);

    // History: every main-frame navigation is a visit.
    contents.on('did-navigate', (_event, url) => {
      if (isAllowedTileUrl(url) && url !== 'about:blank') this.storage.addVisit(url, '');
    });
    contents.on('did-navigate-in-page', (_event, url, isMainFrame) => {
      if (isMainFrame && isAllowedTileUrl(url)) this.storage.addVisit(url, contents.getTitle());
    });
    contents.on('page-title-updated', (_event, title) => {
      this.storage.setVisitTitle(contents.getURL(), title);
    });

    // App shortcuts keep working while the page has keyboard focus.
    contents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return;
      const action = matchShortcut(
        {
          key: input.key,
          ctrl: input.control,
          meta: input.meta,
          alt: input.alt,
          shift: input.shift,
        },
        process.platform,
      );
      if (!action) return;
      event.preventDefault();
      if (LOCAL_ACTIONS.has(action)) {
        if (action === 'devtools') this.toggleDevtools(id);
        else if (action === 'reload') contents.reload();
        else if (action === 'back') this.goBack(id);
        else this.goForward(id);
        return;
      }
      // Everything else is handled by the shell UI, which needs keyboard focus for it.
      this.window.webContents.focus();
      const shortcut: ShortcutEvent = { action, tileId: id };
      this.send(IpcChannel.shortcut, shortcut);
    });

    contents.on('found-in-page', (_event, result) => {
      const found: FindResult = {
        id,
        activeMatch: result.activeMatchOrdinal,
        matches: result.matches,
      };
      this.send(IpcChannel.tileFindResult, found);
    });

    contents.on('context-menu', (_event, params) => this.showContextMenu(id, contents, params));
  }
}
