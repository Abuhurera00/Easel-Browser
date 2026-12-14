import type { LoadedBoard, StoredBoard } from './board';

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
}

/** A page asked to open a link in a new window; the renderer decides where the new tile goes. */
export interface OpenTileRequest {
  parentId: string;
  url: string;
}

export type ZoomDirection = 'in' | 'out';

/** A recent picture of a tile's page, shown whenever the live page is hidden. */
export interface TileSnapshot {
  id: string;
  /** easel-snapshot:// URL of the image on disk. */
  url: string;
}

export const IpcChannel = {
  tileCreate: 'tile:create',
  tileDestroy: 'tile:destroy',
  tileNavigate: 'tile:navigate',
  tileBack: 'tile:back',
  tileForward: 'tile:forward',
  tileReload: 'tile:reload',
  tilesLayout: 'tiles:layout',
  tileState: 'tile:state',
  tileOpenRequest: 'tile:open-request',
  tileFocused: 'tile:focused',
  canvasZoomRequest: 'canvas:zoom-request',
  tileSnapshot: 'tile:snapshot',
  boardLoad: 'board:load',
  boardSave: 'board:save',
  boardSaveSync: 'board:save-sync',
} as const;

export type Unsubscribe = () => void;

export interface TilesApi {
  create(id: string, url: string): void;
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
}

export interface BoardApi {
  load(): Promise<LoadedBoard>;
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
}
