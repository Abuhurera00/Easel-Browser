import type { LoadedBoard, SpaceColor, SpaceIcon, SpaceInfo, StoredBoard } from './board';
import type { ShortcutAction } from './shortcuts';

/** Screen-space bounds in CSS pixels, relative to the window's content area. */
export interface ViewBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Where and how one tile's live page should be shown. Sent every time the canvas changes. */
export interface TileLayout {
  id: string;
  bounds: ViewBounds;
  zoomFactor: number;
  /** Corner radius of the page area in screen pixels. */
  cornerRadius: number;
  visible: boolean;
  /**
   * The tile is shown expanded over the canvas. Escape pressed inside its page restores it,
   * so the main process needs to know.
   */
  presented?: boolean;
  /** Mobile view: the page gets a phone user agent (switching reloads it). */
  mobile?: boolean;
}

/** Live state of a tile's page, pushed from the main process. */
export interface TilePageState {
  id: string;
  url: string;
  title: string;
  faviconUrl: string | null;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  /** Why the last main-frame load failed (Chromium's error name), or null. */
  error: string | null;
}

/** A page asked to open a link in a new window; the renderer decides where the new tile goes. */
export interface OpenTileRequest {
  parentId: string;
  url: string;
  /**
   * Opened in the background (Ctrl/Cmd-click, middle-click, "Open link in new tile"): the
   * source tile keeps selection and keyboard focus.
   */
  background: boolean;
}

export type ZoomDirection = 'in' | 'out';

/** A recent picture of a tile's page, shown whenever the live page is hidden. */
export interface TileSnapshot {
  id: string;
  /** easel-snapshot:// URL of the image on disk. */
  url: string;
}

/** An app shortcut pressed while a page (or the shell) had keyboard focus. */
export interface ShortcutEvent {
  action: ShortcutAction;
  /** The tile whose page had focus, if any. */
  tileId: string | null;
}

export interface FindResult {
  id: string;
  activeMatch: number;
  matches: number;
}

export type PermissionKind =
  'camera' | 'microphone' | 'camera-microphone' | 'notifications' | 'location';

export interface PermissionRequest {
  requestId: string;
  tileId: string;
  origin: string;
  permission: PermissionKind;
}

export type DownloadState = 'progressing' | 'completed' | 'cancelled' | 'interrupted';

export interface DownloadItemInfo {
  id: string;
  filename: string;
  url: string;
  receivedBytes: number;
  totalBytes: number;
  state: DownloadState;
  startedAt: number;
}

export interface HistoryEntry {
  url: string;
  title: string;
  visitCount: number;
  lastVisitedAt: number;
}

export type UpdateStatus =
  | { state: 'idle' }
  /** A newer version exists; it cannot install itself on this platform. */
  | { state: 'available'; version: string }
  | { state: 'downloading'; version: string; percent: number }
  /** Downloaded; installs on restart. */
  | { state: 'ready'; version: string };

export const IpcChannel = {
  tileCreate: 'tile:create',
  tileDestroy: 'tile:destroy',
  tileNavigate: 'tile:navigate',
  tileBack: 'tile:back',
  tileForward: 'tile:forward',
  tileReload: 'tile:reload',
  tilesLayout: 'tiles:layout',
  tilesArea: 'tiles:area',
  tileState: 'tile:state',
  tileOpenRequest: 'tile:open-request',
  tileFocused: 'tile:focused',
  canvasZoomRequest: 'canvas:zoom-request',
  tileSnapshot: 'tile:snapshot',
  boardLoad: 'board:load',
  boardSave: 'board:save',
  boardSaveSync: 'board:save-sync',
  shortcut: 'shortcut',
  tileFind: 'tile:find',
  tileStopFind: 'tile:stop-find',
  tileFindResult: 'tile:find-result',
  tileDevtools: 'tile:devtools',
  tileFocusPage: 'tile:focus-page',
  tileCapture: 'tile:capture',
  tileEscape: 'tile:escape',
  tileDragSource: 'tile:drag-source',
  permissionRequest: 'permission:request',
  permissionReply: 'permission:reply',
  permissionSettled: 'permission:settled',
  downloadUpdate: 'download:update',
  downloadCancel: 'download:cancel',
  downloadShow: 'download:show',
  downloadList: 'download:list',
  downloadClear: 'download:clear',
  historySearch: 'history:search',
  spacesList: 'spaces:list',
  spacesCreate: 'spaces:create',
  spacesRename: 'spaces:rename',
  spacesRecolor: 'spaces:recolor',
  spacesSetIcon: 'spaces:set-icon',
  spacesDelete: 'spaces:delete',
  spacesMenu: 'spaces:menu',
  spacesSetActive: 'spaces:set-active',
  themeGet: 'theme:get',
  themeSet: 'theme:set',
  updateStatus: 'update:status',
  updateGet: 'update:get',
  updateAct: 'update:act',
} as const;

export type Unsubscribe = () => void;

export interface TilesApi {
  /** Where the canvas is in the window; page views are clipped to it. */
  setArea(area: ViewBounds): void;
  create(id: string, url: string, mobile: boolean): void;
  destroy(id: string): void;
  navigate(id: string, url: string): void;
  goBack(id: string): void;
  goForward(id: string): void;
  reload(id: string): void;
  /** Full layout for every live tile, in draw order (last is on top). */
  layout(layouts: readonly TileLayout[]): void;
  onState(listener: (state: TilePageState) => void): Unsubscribe;
  onOpenRequest(listener: (request: OpenTileRequest) => void): Unsubscribe;
  onFocused(listener: (id: string) => void): Unsubscribe;
  onZoomRequest(listener: (direction: ZoomDirection) => void): Unsubscribe;
  onSnapshot(listener: (snapshot: TileSnapshot) => void): Unsubscribe;
  find(id: string, text: string, options: { forward: boolean; findNext: boolean }): void;
  stopFind(id: string): void;
  onFindResult(listener: (result: FindResult) => void): Unsubscribe;
  toggleDevtools(id: string): void;
  /** Give keyboard focus back to a tile's page. */
  focusPage(id: string): void;
  /**
   * Take a snapshot of a visible page now. Resolves once the snapshot event has been sent (true)
   * or when there was nothing to capture (false).
   */
  capture(id: string): Promise<boolean>;
  /** Which tile a dropped link was dragged out of, if any. */
  dragSource(url: string): Promise<string | null>;
  /** Escape was pressed inside the page of an expanded tile. */
  onEscape(listener: (id: string) => void): Unsubscribe;
  onShortcut(listener: (event: ShortcutEvent) => void): Unsubscribe;
}

export interface PermissionsApi {
  onRequest(listener: (request: PermissionRequest) => void): Unsubscribe;
  /** A request ended without an answer (page closed or put to sleep). */
  onSettled(listener: (requestId: string) => void): Unsubscribe;
  reply(requestId: string, allow: boolean): void;
}

export interface DownloadsApi {
  list(): Promise<DownloadItemInfo[]>;
  onUpdate(listener: (item: DownloadItemInfo) => void): Unsubscribe;
  cancel(id: string): void;
  showInFolder(id: string): void;
  /** Forget finished downloads; the files stay on disk. */
  clearFinished(): void;
}

export interface UpdatesApi {
  current(): Promise<UpdateStatus>;
  onStatus(listener: (status: UpdateStatus) => void): Unsubscribe;
  /** Restart to install (when ready) or open the download page (when available). */
  act(): void;
}

/** What the user picked in a space's menu. "delete" means they also confirmed it. */
export type SpaceMenuChoice = 'rename' | 'delete' | { color: SpaceColor } | { icon: SpaceIcon };

export interface SpacesApi {
  list(): Promise<{ spaces: SpaceInfo[]; activeId: string }>;
  create(): Promise<SpaceInfo>;
  rename(id: string, name: string): void;
  recolor(id: string, color: SpaceColor): void;
  setIcon(id: string, icon: SpaceIcon): void;
  /** Delete a space that is not the active one, with its tiles. */
  remove(id: string): Promise<boolean>;
  /** Show the space's menu (rename, colour, delete) at the pointer. */
  menu(id: string): Promise<SpaceMenuChoice | null>;
  setActive(id: string): void;
}

export type ThemeSetting = 'system' | 'light' | 'dark';

export interface ThemeApi {
  get(): Promise<ThemeSetting>;
  set(theme: ThemeSetting): void;
}

export interface HistoryApi {
  search(query: string): Promise<HistoryEntry[]>;
}

export interface BoardApi {
  load(spaceId: string): Promise<LoadedBoard>;
  /** Save in the background. */
  save(board: StoredBoard): void;
  /** Save and wait; used when the window is closing. */
  saveNow(board: StoredBoard): void;
}

/** Runtime settings passed from the main process at startup. */
export interface EaselConfig {
  /** Unload a page after it has been hidden this long. */
  hibernateAfterMs: number;
  /** Keep at most this many hidden pages loaded. */
  maxWarmTiles: number;
}

export const DEFAULT_CONFIG: EaselConfig = {
  hibernateAfterMs: 120_000,
  maxWarmTiles: 6,
};

/** Data and functions the preload script exposes to the renderer as `window.easel`. */
export interface EaselApi {
  platform: string;
  versions: {
    app: string;
    electron: string;
    chrome: string;
    node: string;
  };
  config: EaselConfig;
  tiles: TilesApi;
  board: BoardApi;
  permissions: PermissionsApi;
  downloads: DownloadsApi;
  history: HistoryApi;
  updates: UpdatesApi;
  spaces: SpacesApi;
  theme: ThemeApi;
}
