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
import { mobileClientHints, userAgentFor } from './user-agent';
import {
  escapeLeavesExpanded,
  parseProbe,
  pickDragSource,
  PROBE_READ,
  PROBE_SCRIPT,
  PROBE_WORLD,
  type ProbeState,
} from './page-probe';

/** How long an Escape press is given to reach the page's own handlers. */
const ESCAPE_CHECK_MS = 40;

/** How long a re-zoomed page stays behind its snapshot before it is shown. */
const REVEAL_DELAY_MS = 60;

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
  /** The snapshot being taken, if any. */
  capturing: Promise<boolean> | false;
  /** Shown expanded over the canvas (see TileLayout.presented). */
  presented: boolean;
  /** Mobile view: phone user agent and client hints. */
  mobile: boolean;
  /** Escape presses the page's probe had counted at the last check. */
  escapes: number;
  /** Pending reveal of a page that was just re-zoomed (see layout). */
  revealTimer?: NodeJS.Timeout | undefined;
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
  /** WebContents ids of pages in mobile view, for request headers. */
  private readonly mobileContents = new Set<number>();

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
    // Pages in mobile view must look like a phone in request headers too, not only in the
    // user agent string.
    tileSession().webRequest.onBeforeSendHeaders((details, callback) => {
      const mobile =
        details.webContentsId !== undefined && this.mobileContents.has(details.webContentsId);
      callback({
        requestHeaders: mobile ? mobileClientHints(details.requestHeaders) : details.requestHeaders,
      });
    });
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

  create(id: string, url: string, mobile = false): void {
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
        // Chromium shares page zoom between pages of the same site by default. Every tile has
        // its own zoom (it follows the canvas, and an expanded tile differs from its siblings).
        zoomMode: 'isolated',
      },
    });
    view.setVisible(false);
    view.setBackgroundColor('#ffffff');
    view.webContents.setUserAgent(userAgentFor(mobile, process.versions.chrome));
    if (mobile) this.mobileContents.add(view.webContents.id);
    this.layer.addChildView(view);
    this.tiles.set(id, {
      view,
      bounds: null,
      zoomFactor: 1,
      cornerRadius: 0,
      visible: false,
      lastSnapshotAt: 0,
      capturing: false,
      presented: false,
      mobile,
      escapes: 0,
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

  /** Switch a page between desktop and mobile view; the page reloads to get its new layout. */
  private setMobile(entry: TileEntry, mobile: boolean): void {
    entry.mobile = mobile;
    const contents = entry.view.webContents;
    if (contents.isDestroyed()) return;
    if (mobile) this.mobileContents.add(contents.id);
    else this.mobileContents.delete(contents.id);
    contents.setUserAgent(userAgentFor(mobile, process.versions.chrome));
    // Reload once the page has its new size (sent in the same layout), so the new document
    // starts at phone or desktop width rather than re-laying out after it loads.
    setTimeout(() => {
      if (contents.isDestroyed()) return;
      const url = contents.getURL();
      if (url && url !== 'about:blank') contents.reload();
    }, 80);
  }

  destroy(id: string): void {
    const entry = this.tiles.get(id);
    if (!entry) return;
    clearTimeout(entry.historyTimer);
    clearTimeout(entry.revealTimer);
    this.saveHistory(id, entry);
    this.tiles.delete(id);
    this.order = this.order.filter((other) => other !== id);
    this.layer.removeChildView(entry.view);
    this.mobileContents.delete(entry.view.webContents.id);
    entry.view.webContents.close();
    this.errors.delete(id);
    this.favicons.delete(id);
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

      entry.presented = layout.presented === true;
      const mobile = layout.mobile === true;
      if (mobile !== entry.mobile) this.setMobile(entry, mobile);
      const visible = layout.visible && layout.bounds.width >= 1 && layout.bounds.height >= 1;
      // Zoom is applied even while hidden: it takes the page a frame or two to re-render at a
      // new zoom, so doing it early means the page is already right when it is shown again.
      const zoomFactor = Math.min(MAX_PAGE_ZOOM, Math.max(MIN_PAGE_ZOOM, layout.zoomFactor));
      const rezoomed = Math.abs(zoomFactor - entry.zoomFactor) > 1e-4;
      if (rezoomed) {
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
          void this.captureSnapshot(layout.id);
          this.recordScroll(layout.id);
        }
        clearTimeout(entry.revealTimer);
        entry.revealTimer = undefined;
        entry.visible = visible;
        if (visible && rezoomed) {
          // A page shown at a new zoom needs a frame or two to re-render; until then the tile's
          // snapshot (already at the right size) stays in view instead of a stale frame.
          entry.revealTimer = setTimeout(() => {
            entry.revealTimer = undefined;
            if (entry.visible && !entry.view.webContents.isDestroyed()) entry.view.setVisible(true);
          }, REVEAL_DELAY_MS);
        } else {
          entry.view.setVisible(visible);
        }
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
  private openInNewTile(parentId: string, url: string, background: boolean): void {
    if (!isAllowedTileUrl(url) || url === 'about:blank') return;
    const request: OpenTileRequest = { parentId, url, background };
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
        {
          label: 'Open link in new tile',
          click: () => this.openInNewTile(id, params.linkURL, true),
        },
        { label: 'Copy link address', click: () => clipboard.writeText(params.linkURL) },
      ]);
    }
    if (params.mediaType === 'image' && params.srcURL) {
      section([
        ...(isAllowedTileUrl(params.srcURL)
          ? [
              {
                label: 'Open image in new tile',
                click: () => this.openInNewTile(id, params.srcURL, true),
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
            this.openInNewTile(
              id,
              DEFAULT_SEARCH_URL + encodeURIComponent(text.slice(0, 500)),
              false,
            ),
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
        void this.captureSnapshot(id);
      }
    }
  }

  private readProbe(id: string): Promise<ProbeState | null> {
    const contents = this.tiles.get(id)?.view.webContents;
    if (!contents || contents.isDestroyed()) return Promise.resolve(null);
    return contents
      .executeJavaScriptInIsolatedWorld(PROBE_WORLD, [{ code: PROBE_READ }])
      .then(parseProbe, () => null);
  }

  /** After an Escape in an expanded page: leave unless the page handled the key itself. */
  private async checkEscape(id: string): Promise<void> {
    // Let the key reach the page's own handlers first.
    await new Promise((resolve) => setTimeout(resolve, ESCAPE_CHECK_MS));
    const entry = this.tiles.get(id);
    if (!entry?.presented) return;
    const state = await this.readProbe(id);
    const leave = escapeLeavesExpanded(state, entry.escapes);
    if (state) entry.escapes = state.escapes;
    if (leave) this.send(IpcChannel.tileEscape, id);
  }

  /** Which tile a link dropped on the canvas was dragged out of, if any. */
  async dragSource(url: string): Promise<string | null> {
    const ids = [...this.tiles.keys()];
    const states = await Promise.all(ids.map((id) => this.readProbe(id)));
    return pickDragSource(
      ids.map((id, index) => ({ id, state: states[index] ?? null })),
      url,
      Date.now(),
    );
  }

  /** Snapshot a visible page now, e.g. right before the shell animates its tile. */
  capture(id: string): Promise<boolean> {
    return this.captureSnapshot(id);
  }

  private captureSnapshot(id: string): Promise<boolean> {
    const entry = this.tiles.get(id);
    if (!entry || !entry.visible || entry.view.webContents.isDestroyed()) {
      return Promise.resolve(false);
    }
    if (entry.capturing) return entry.capturing;
    const capturing = entry.view.webContents
      .capturePage()
      .then((image) => {
        if (image.isEmpty() || !this.tiles.has(id)) return false;
        const { width } = image.getSize();
        const scaled =
          width > SNAPSHOT_MAX_WIDTH ? image.resize({ width: SNAPSHOT_MAX_WIDTH }) : image;
        const url = this.storage.saveSnapshot(id, scaled.toJPEG(75));
        if (!url) return false;
        const snapshot: TileSnapshot = { id, url };
        entry.lastSnapshotAt = Date.now();
        this.send(IpcChannel.tileSnapshot, snapshot);
        return true;
      })
      .catch(() => false)
      .finally(() => {
        entry.capturing = false;
      });
    entry.capturing = capturing;
    return capturing;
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
      error: this.errors.get(id) ?? null,
    };
    this.send(IpcChannel.tileState, state);
  }

  private readonly favicons = new Map<string, string>();
  /** Chromium error name of each tile's last failed main-frame load. */
  private readonly errors = new Map<string, string>();

  private wire(id: string, view: WebContentsView): void {
    const contents = view.webContents;
    const push = () => this.pushState(id);

    contents.on('did-start-loading', push);
    // A fresh document gets a fresh probe (see page-probe.ts).
    contents.on('dom-ready', () => {
      const entry = this.tiles.get(id);
      if (entry) entry.escapes = 0;
      contents
        .executeJavaScriptInIsolatedWorld(PROBE_WORLD, [{ code: PROBE_SCRIPT }])
        .catch(() => {});
    });
    contents.once('did-finish-load', () => this.restoreScroll(id));
    contents.on('did-stop-loading', () => {
      push();
      // Give the page a moment to paint, then take a fresh snapshot.
      setTimeout(() => void this.captureSnapshot(id), 600);
    });
    contents.on('did-navigate', push);
    contents.on('did-navigate-in-page', push);
    contents.on('page-title-updated', push);
    for (const event of ['did-navigate', 'did-navigate-in-page', 'page-title-updated'] as const) {
      contents.on(event as 'did-navigate', () => this.scheduleHistorySave(id));
    }
    // A failed load stays failed until the next main-frame navigation starts (Chromium then
    // shows an empty error page, which the shell replaces with its own).
    contents.on('did-fail-load', (_event, code, description, _url, isMainFrame) => {
      // -3 is ERR_ABORTED: the user stopped it, or another navigation replaced it.
      if (isMainFrame && code !== -3)
        this.errors.set(id, truncate(description || `Error ${code}`, 80));
      push();
    });
    contents.on('page-favicon-updated', (_event, favicons) => {
      const icon = favicons.find((candidate) => /^https?:/.test(candidate));
      if (icon) this.favicons.set(id, icon);
      else this.favicons.delete(id);
      push();
    });
    contents.on('did-start-navigation', (details) => {
      if (details.isMainFrame && !details.isSameDocument) {
        this.favicons.delete(id);
        if (this.errors.delete(id)) push();
      }
    });

    // Only web URLs may load in a tile.
    contents.on('will-navigate', (event) => {
      if (!isAllowedTileUrl(event.url)) event.preventDefault();
    });
    contents.on('will-redirect', (event) => {
      if (!isAllowedTileUrl(event.url)) event.preventDefault();
    });

    // Links that want a new window become new tiles next to this one.
    // Ctrl/Cmd-click and middle-click arrive as background-tab; target=_blank as foreground-tab.
    contents.setWindowOpenHandler(({ url, disposition }) => {
      if (isAllowedTileUrl(url) && url !== 'about:blank') {
        this.openInNewTile(id, url, disposition === 'background-tab');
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
      // Escape leaves an expanded tile, like leaving full screen, unless the page uses it
      // itself (to close its own menu or dialog). The page sees the key first and keeps focus.
      const plain = !input.control && !input.meta && !input.alt && !input.shift;
      if (input.key === 'Escape' && plain && this.tiles.get(id)?.presented) {
        void this.checkEscape(id);
        return;
      }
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
