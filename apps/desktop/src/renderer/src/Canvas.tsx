import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  boardReducer,
  clampZoom,
  DEFAULT_CAMERA,
  DEFAULT_TILE_SIZE,
  MOBILE_TILE_SIZE,
  handleAt,
  handleCursor,
  itemAt,
  itemsInRect,
  MIN_TILE_SIZE,
  panBy,
  placeBeside,
  rectFromPoints,
  rectUnion,
  resizeRect,
  screenToCanvas,
  translateRect,
  type BoardState,
  type Camera,
  type Point,
  type Size,
  type Rect,
  type ResizeHandle,
  type Tile,
} from '@easel/canvas-core';
import type { SpaceColor, SpaceIcon, SpaceInfo, StoredBoard } from '../../shared/board';
import type { FindResult, PermissionRequest } from '../../shared/ipc';
import { matchShortcut, type ShortcutAction } from '../../shared/shortcuts';
import { CommandPalette, type PaletteChoice } from './CommandPalette';
import { Downloads } from './Downloads';
import { PermissionPrompts, promptRects } from './PermissionPrompts';
import { SpacesBar } from './SpacesBar';
import { ThemeToggle } from './ThemeToggle';
import { TileRail } from './TileRail';
import { Icon } from './Icons';
import { TrailsLayer } from './TrailsLayer';
import { UpdateBanner } from './UpdateBanner';
import { useCameraAnimation } from './useCameraAnimation';
import { TileView, type TileCommands } from './TileView';
import { TileLabels } from './TileLabels';
import { useLiveTiles, type PresentedPage } from './useLiveTiles';
import { useExpand } from './useExpand';
import {
  carriesLink,
  dropRect,
  droppedUrl,
  expandedFrame,
  presentationAt,
  presentedPageBounds,
} from './presentation';
import { SelectionOverlay } from './SelectionOverlay';
import { Toolbar } from './Toolbar';
import { useStableOrder } from './useStableOrder';
import { useViewportSize } from './useViewportSize';
import { ConfirmDialog, type ConfirmRequest } from './ConfirmDialog';
import { SpaceMenu, type SpaceMenuAnchor } from './SpaceMenu';

const GRID_SIZE = 32;
/** Grab distance for resize handles, in screen pixels. */
const HANDLE_TOLERANCE_PX = 6;
/** Movement below this (screen pixels) counts as a click, not a drag. */
const DRAG_THRESHOLD_PX = 3;
/** A tile opened from a link moves into place for this long; its page is shown after it. */
const ARRIVAL_MS = 340 + 120;
/** No dragover for this long means the drag left or was cancelled (Escape gives no dragleave). */
const DRAG_IDLE_MS = 350;
/** A link dropped this soon after a page was pressed counts as dragged out of that page. */
const NO_RECTS: readonly Rect[] = [];
/** Window edges taken by the floating controls, which a new tile opens clear of. */
const CHROME_INSETS = { top: 56, right: 16, bottom: 64, left: 64 };

/**
 * A camera that shows `rect` whole inside the part of the window the floating controls leave
 * free, `padding` pixels inside it, so every page in it can be live.
 */
function fitClearOfChrome(rect: Rect, viewport: Size, padding: number): Camera {
  const left = CHROME_INSETS.left + padding;
  const top = CHROME_INSETS.top + padding;
  const width = Math.max(1, viewport.width - left - CHROME_INSETS.right - padding);
  const height = Math.max(1, viewport.height - top - CHROME_INSETS.bottom - padding);
  const zoom = clampZoom(
    Math.min(width / Math.max(1, rect.width), height / Math.max(1, rect.height)),
  );
  return {
    zoom,
    x: rect.x + rect.width / 2 - (left + width / 2) / zoom,
    y: rect.y + rect.height / 2 - (top + height / 2) / zoom,
  };
}

/**
 * Where to centre a new tile asked for at `screen`: moved just enough that the whole tile is
 * clear of the floating controls (pages under them are not live), when it fits at all.
 */
function clearOfChrome(screen: Point, zoom: number, viewport: Size): Point {
  const clamp = (value: number, size: number, start: number, end: number) => {
    const half = (size * zoom) / 2;
    const min = start + half;
    const max = end - half;
    return min > max ? value : Math.min(max, Math.max(min, value));
  };
  return {
    x: clamp(
      screen.x,
      DEFAULT_TILE_SIZE.width,
      CHROME_INSETS.left,
      viewport.width - CHROME_INSETS.right,
    ),
    y: clamp(
      screen.y,
      DEFAULT_TILE_SIZE.height,
      CHROME_INSETS.top,
      viewport.height - CHROME_INSETS.bottom,
    ),
  };
}
/** Space kept clear around a floating control before a page under it steps back. */
const ISLAND_CLEARANCE = 6;
/** An expanded tile starts below the window's title area (window buttons, traffic lights). */
const EXPANDED_TOP = 44;
const DRAG_SOURCE_MS = 15_000;

type Gesture =
  | { kind: 'pan'; lastScreen: Point }
  | {
      kind: 'move';
      startCanvas: Point;
      startScreen: Point;
      originals: Record<string, Rect>;
      moved: boolean;
    }
  | { kind: 'resize'; id: string; handle: ResizeHandle; startCanvas: Point; original: Rect }
  | { kind: 'marquee'; startCanvas: Point; additive: boolean; baseSelection: string[] };

function createTile(center: Point): Tile {
  return {
    id: crypto.randomUUID(),
    title: 'New tile',
    x: center.x - DEFAULT_TILE_SIZE.width / 2,
    y: center.y - DEFAULT_TILE_SIZE.height / 2,
    width: DEFAULT_TILE_SIZE.width,
    height: DEFAULT_TILE_SIZE.height,
  };
}

function toStoredBoard(spaceId: string, tiles: readonly Tile[], camera: Camera): StoredBoard {
  return {
    id: spaceId,
    name: 'Home',
    camera: { x: camera.x, y: camera.y, zoom: camera.zoom },
    tiles: tiles.map((tile) => ({
      id: tile.id,
      title: tile.title,
      url: tile.url ?? null,
      parentId: tile.parentId ?? null,
      faviconUrl: tile.faviconUrl ?? null,
      view: tile.view ?? 'desktop',
      x: tile.x,
      y: tile.y,
      width: tile.width,
      height: tile.height,
    })),
  };
}

function initialBoard(): BoardState {
  return { tiles: [], selectedIds: [] };
}

function isEditableTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  );
}

export function Canvas() {
  const containerRef = useRef<HTMLDivElement>(null);
  const spacesIsland = useRef<HTMLDivElement>(null);
  const tabsIsland = useRef<HTMLDivElement>(null);
  const boardIsland = useRef<HTMLDivElement>(null);
  const appIsland = useRef<HTMLDivElement>(null);
  /** Screen areas (canvas-local) the shell's floating controls take: pages under them wait. */
  const [islandRects, setIslandRects] = useState<Rect[]>([]);
  /** The corner the system's window buttons are drawn over (Windows and Linux). */
  const [windowButtons, setWindowButtons] = useState<Rect | null>(null);
  const viewport = useViewportSize(containerRef);
  const [board, dispatch] = useReducer(boardReducer, undefined, initialBoard);
  const [camera, setCamera] = useState<Camera>(DEFAULT_CAMERA);
  const [marquee, setMarquee] = useState<Rect | null>(null);
  const [cursor, setCursor] = useState('default');
  const [spaceHeld, setSpaceHeld] = useState(false);
  const gesture = useRef<Gesture | null>(null);
  const hasFitted = useRef(false);
  /** The page pressed most recently (a link dragged out of it starts with this press). */
  const lastPagePress = useRef<{ id: string; at: number } | null>(null);

  // Latest values for event handlers that are registered once.
  const [spaces, setSpaces] = useState<SpaceInfo[]>([]);
  /** The space whose board is currently in state (what autosave writes to). */
  const loadedSpace = useRef<string | null>(null);
  const latest = useRef({ board, camera, viewport, spaces, expandedId: null as string | null });

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [downloadsOpen, setDownloadsOpen] = useState(false);
  /** The open space menu, and the open confirmation (both HTML, so pages step back for them). */
  const [spaceMenu, setSpaceMenu] = useState<SpaceMenuAnchor | null>(null);
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);
  const [findTileId, setFindTileId] = useState<string | null>(null);
  const [findResults, setFindResults] = useState<ReadonlyMap<string, FindResult>>(new Map());
  const [permissionRequests, setPermissionRequests] = useState<PermissionRequest[]>([]);

  const getCamera = useCallback(() => latest.current.camera, []);
  const {
    animate: animateCamera,
    zoomBy: glideZoomBy,
    zoomTo: glideZoomTo,
    moving: animating,
    stop: stopCamera,
  } = useCameraAnimation(setCamera, getCamera);
  const tilesApi = window.easel.tiles;

  // Expand: one tile shown over the board at screen scale. Presentation only; nothing about the
  // board (camera, geometry, other pages) changes, and none of it is saved.
  const prepareExpand = useCallback((id: string) => tilesApi.capture(id), [tilesApi]);
  const {
    state: expandState,
    toggle: toggleExpand,
    expand: expandTile,
    restore: restoreExpanded,
    clear: clearExpanded,
  } = useExpand(prepareExpand);
  const expandedTile = expandState.id
    ? board.tiles.find((tile) => tile.id === expandState.id)
    : undefined;
  const presentation =
    expandedTile && viewport.width > 0
      ? presentationAt(
          expandedTile,
          camera,
          expandedFrame(viewport, expandedTile.view, EXPANDED_TOP),
          expandState.progress,
        )
      : undefined;
  const presentedPage: PresentedPage | null =
    presentation && expandedTile
      ? {
          id: expandedTile.id,
          bounds: presentedPageBounds(presentation),
          visible: expandState.settled,
        }
      : null;

  /** Tiles moving out of the tile that opened them: from-rect by id. */
  const [arrivals, setArrivals] = useState<ReadonlyMap<string, Rect>>(new Map());
  const arrivingIds = useMemo(() => new Set(arrivals.keys()), [arrivals]);
  /** Where a dragged link would land, in canvas units. */
  const [dropPreview, setDropPreview] = useState<Rect | null>(null);

  // Live pages are native views drawn above the shell UI; hide them while an overlay is open.
  const { pages, snapshots, layouts, hibernated, restore } = useLiveTiles(
    board.tiles,
    camera,
    viewport,
    dispatch,
    paletteOpen || downloadsOpen || animating || spaceMenu !== null || confirmRequest !== null,
    [
      ...promptRects(camera, board.tiles, permissionRequests),
      ...(windowButtons ? [windowButtons] : []),
    ],
    presentedPage,
    arrivingIds,
    // An expanded tile has the stage; the islands step aside for it.
    expandState.id ? NO_RECTS : islandRects,
  );
  const expandedId = expandedTile?.id ?? null;
  useLayoutEffect(() => {
    latest.current = { board, camera, viewport, spaces, expandedId };
  });

  // Measure the floating controls whenever they or the window change size.
  useLayoutEffect(() => {
    const container = containerRef.current;
    const islands = [spacesIsland, tabsIsland, boardIsland, appIsland]
      .map((ref) => ref.current)
      .filter((element): element is HTMLDivElement => element !== null);
    if (!container) return;
    const measure = () => {
      const base = container.getBoundingClientRect();
      const rects = islands
        .map((element) => element.getBoundingClientRect())
        .filter((rect) => rect.width > 0 && rect.height > 0)
        .map((rect) => ({
          x: Math.round(rect.left - base.left) - ISLAND_CLEARANCE,
          y: Math.round(rect.top - base.top) - ISLAND_CLEARANCE,
          width: Math.round(rect.width) + ISLAND_CLEARANCE * 2,
          height: Math.round(rect.height) + ISLAND_CLEARANCE * 2,
        }));
      setIslandRects((current) =>
        JSON.stringify(current) === JSON.stringify(rects) ? current : rects,
      );
      const overlay = (
        navigator as Navigator & {
          windowControlsOverlay?: { visible: boolean; getTitlebarAreaRect(): DOMRect };
        }
      ).windowControlsOverlay;
      const free = overlay?.visible ? overlay.getTitlebarAreaRect() : null;
      const buttons =
        free && free.width > 0
          ? {
              x: Math.round(free.right - base.left),
              y: 0,
              width: Math.max(0, Math.round(base.right - free.right)),
              height: Math.round(free.height),
            }
          : null;
      setWindowButtons((current) =>
        JSON.stringify(current) === JSON.stringify(buttons) ? current : buttons,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const element of islands) observer.observe(element);
    return () => observer.disconnect();
  }, [viewport.width, viewport.height]);

  // Page views are clipped to the canvas area; tell the main process where it is.
  useEffect(() => {
    const rect = containerRef.current?.getBoundingClientRect();
    tilesApi.setArea({
      x: rect?.left ?? 0,
      y: rect?.top ?? 0,
      width: viewport.width,
      height: viewport.height,
    });
  }, [tilesApi, viewport.width, viewport.height]);
  /** Camera to return to when leaving focus mode. */
  const cameraBeforeFocus = useRef<Camera | null>(null);

  const focusTile = useCallback(
    (id: string) => {
      const { board: currentBoard, camera: currentCamera, viewport: size } = latest.current;
      const tile = currentBoard.tiles.find((candidate) => candidate.id === id);
      if (!tile || size.width === 0) return;
      dispatch({ type: 'select', ids: [id] });
      dispatch({ type: 'bringToFront', ids: [id] });
      // While a tile is expanded, jumping to another one expands that one instead.
      const expanded = latest.current.expandedId;
      if (expanded) {
        if (expanded !== id) expandTile(id);
        return;
      }
      cameraBeforeFocus.current ??= currentCamera;
      // Fill the window, keeping room for the floating label above the tile.
      const target = fitClearOfChrome(
        { ...tile, y: tile.y - 30, height: tile.height + 30 },
        size,
        8,
      );
      animateCamera(currentCamera, target);
    },
    [animateCamera, expandTile],
  );

  /** Put an expanded tile back. Only acts when one is actually expanded. */
  const leaveExpanded = useCallback(
    (): boolean => (latest.current.expandedId ? restoreExpanded() : false),
    [restoreExpanded],
  );

  const leaveFocus = useCallback((): boolean => {
    const previous = cameraBeforeFocus.current;
    if (!previous) return false;
    cameraBeforeFocus.current = null;
    animateCamera(latest.current.camera, previous);
    return true;
  }, [animateCamera]);
  const hiddenPages = new Set(layouts.filter((layout) => !layout.visible).map((l) => l.id));

  const commands = useMemo<TileCommands>(
    () => ({
      submitAddress: (id, url) => {
        const tile = latest.current.board.tiles.find((candidate) => candidate.id === id);
        if (tile?.url) tilesApi.navigate(id, url);
        else dispatch({ type: 'updateTile', id, patch: { url } });
      },
      goBack: (id) => tilesApi.goBack(id),
      goForward: (id) => tilesApi.goForward(id),
      reload: (id) => tilesApi.reload(id),
      toggleExpand: (id) => {
        dispatch({ type: 'select', ids: [id] });
        toggleExpand(id);
      },
      toggleView: (id) => {
        const tile = latest.current.board.tiles.find((candidate) => candidate.id === id);
        if (!tile) return;
        const view = tile.view === 'mobile' ? 'desktop' : 'mobile';
        // Mobile takes a phone's shape so the page lays out at exactly phone width; desktop
        // goes back to a laptop-like tile. The top-left corner stays put.
        const size = view === 'mobile' ? MOBILE_TILE_SIZE : DEFAULT_TILE_SIZE;
        dispatch({ type: 'select', ids: [id] });
        dispatch({ type: 'updateTile', id, patch: { view } });
        dispatch({ type: 'setRects', rects: { [id]: { x: tile.x, y: tile.y, ...size } } });
      },
      find: (id, text, options) => tilesApi.find(id, text, options),
      closeFind: (id) => {
        tilesApi.stopFind(id);
        setFindTileId(null);
        tilesApi.focusPage(id);
      },
    }),
    [tilesApi, toggleExpand],
  );

  // Tiles are drawn in a fixed DOM order and stacked with z-index (see useStableOrder).
  const renderOrder = useStableOrder(board.tiles.map((tile) => tile.id));
  const stacking = new Map(board.tiles.map((tile, index) => [tile.id, index]));
  const tilesById = new Map(board.tiles.map((tile) => [tile.id, tile]));

  const selectedSet = new Set(board.selectedIds);
  const selectedTiles = board.tiles.filter((tile) => selectedSet.has(tile.id));
  const singleSelected = selectedTiles.length === 1 ? selectedTiles[0] : undefined;

  const toLocal = useCallback((clientX: number, clientY: number): Point => {
    const bounds = containerRef.current?.getBoundingClientRect();
    return { x: clientX - (bounds?.left ?? 0), y: clientY - (bounds?.top ?? 0) };
  }, []);

  const viewportCenter = useCallback(
    (): Point => ({ x: latest.current.viewport.width / 2, y: latest.current.viewport.height / 2 }),
    [],
  );

  const fitBoard = useCallback(
    (animated: boolean) => {
      leaveExpanded();
      const { board: currentBoard, viewport: size, camera: current } = latest.current;
      const bounds = rectUnion(currentBoard.tiles);
      if (!bounds || size.width === 0) return;
      const target = fitClearOfChrome(bounds, size, 24);
      if (animated) animateCamera(current, target);
      else setCamera(target);
    },
    [leaveExpanded, animateCamera],
  );
  const zoomToFit = useCallback(() => fitBoard(true), [fitBoard]);

  // Explicit board zoom and new tiles act on the board, so an expanded tile goes back first.
  const zoomBy = useCallback(
    (factor: number) => {
      leaveExpanded();
      glideZoomBy(viewportCenter(), factor);
    },
    [leaveExpanded, viewportCenter, glideZoomBy],
  );

  const resetZoom = useCallback(() => {
    leaveExpanded();
    glideZoomTo(viewportCenter(), 1);
  }, [leaveExpanded, viewportCenter, glideZoomTo]);

  const addTileAtScreen = useCallback(
    (screen: Point) => {
      if (!loadedSpace.current) return; // the board is still loading
      leaveExpanded();
      const { camera: current, viewport: size } = latest.current;
      const center = screenToCanvas(current, clearOfChrome(screen, current.zoom, size));
      dispatch({ type: 'addTile', tile: createTile(center) });
    },
    [leaveExpanded],
  );

  // Spaces: each one is a board. Nothing is saved until a board has finished loading, so an
  // empty first render can never overwrite real data.
  const [spaceId, setSpaceId] = useState<string | null>(null);
  const [renamingSpace, setRenamingSpace] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void window.easel.spaces.list().then(({ spaces: list, activeId }) => {
      if (cancelled) return;
      setSpaces(list);
      setSpaceId(activeId);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!spaceId) return;
    let cancelled = false;
    void window.easel.board.load(spaceId).then((saved) => {
      if (cancelled || !saved) return;
      const tiles: Tile[] = saved.tiles.map((stored) => {
        const tile: Tile = {
          id: stored.id,
          title: stored.title,
          x: stored.x,
          y: stored.y,
          width: stored.width,
          height: stored.height,
        };
        if (stored.url) tile.url = stored.url;
        if (stored.parentId) tile.parentId = stored.parentId;
        if (stored.faviconUrl) tile.faviconUrl = stored.faviconUrl;
        if (stored.view === 'mobile') tile.view = 'mobile';
        return tile;
      });
      dispatch({ type: 'replaceBoard', tiles });
      restore(
        tiles.filter((tile) => tile.url).map((tile) => tile.id),
        saved.snapshots,
      );
      setCamera(saved.camera);
      hasFitted.current = true;
      loadedSpace.current = saved.id;
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [spaceId, restore]);

  /** Save the board that is on screen right now, synchronously. */
  const flushSave = useCallback(() => {
    const id = loadedSpace.current;
    if (!id) return;
    const { board: currentBoard, camera: currentCamera } = latest.current;
    window.easel.board.saveNow(toStoredBoard(id, currentBoard.tiles, currentCamera));
  }, []);

  const switchSpace = useCallback(
    (id: string) => {
      if (id === loadedSpace.current) return;
      flushSave();
      loadedSpace.current = null;
      cameraBeforeFocus.current = null;
      clearExpanded();
      setArrivals(new Map());
      setDropPreview(null);
      setLoaded(false);
      setFindTileId(null);
      setPaletteOpen(false);
      setSpaceId(id);
      window.easel.spaces.setActive(id);
    },
    [flushSave, clearExpanded, setPaletteOpen],
  );

  const createSpace = useCallback(() => {
    void window.easel.spaces.create().then((space) => {
      setSpaces((current) => [...current, space]);
      switchSpace(space.id);
    });
  }, [switchSpace]);

  const openSpaceMenu = useCallback(
    (id: string, anchor: DOMRect) => {
      setPaletteOpen(false);
      setDownloadsOpen(false);
      setSpaceMenu({ id, left: anchor.left, bottom: anchor.bottom });
    },
    [setPaletteOpen, setDownloadsOpen, setSpaceMenu],
  );
  const closeSpaceMenu = useCallback(() => setSpaceMenu(null), [setSpaceMenu]);

  const setSpaceColor = useCallback((id: string, color: SpaceColor) => {
    window.easel.spaces.recolor(id, color);
    setSpaces((current) => current.map((space) => (space.id === id ? { ...space, color } : space)));
  }, []);

  const setSpaceIcon = useCallback((id: string, icon: SpaceIcon) => {
    window.easel.spaces.setIcon(id, icon);
    setSpaces((current) => current.map((space) => (space.id === id ? { ...space, icon } : space)));
  }, []);

  /** Ask first (in the app's own dialog), then delete a space and its tiles. */
  const askDeleteSpace = useCallback(
    (id: string) => {
      setSpaceMenu(null);
      const space = latest.current.spaces.find((candidate) => candidate.id === id);
      if (!space || latest.current.spaces.length <= 1) return;
      const counted =
        id === loadedSpace.current
          ? Promise.resolve(latest.current.board.tiles.length)
          : window.easel.spaces.tileCount(id);
      void counted.then((count) => {
        setConfirmRequest({
          title: `Delete “${space.name}”?`,
          body:
            count > 0
              ? `Its ${count} ${count === 1 ? 'tile' : 'tiles'} will be closed. This cannot be undone.`
              : 'This space is empty. This cannot be undone.',
          confirmLabel: 'Delete space',
          danger: true,
          onConfirm: () => {
            const fallback = latest.current.spaces.find((candidate) => candidate.id !== id);
            if (!fallback) return;
            if (id === loadedSpace.current) switchSpace(fallback.id);
            void window.easel.spaces.remove(id).then((removed) => {
              if (removed) setSpaces((current) => current.filter((item) => item.id !== id));
            });
          },
        });
      });
    },
    [setConfirmRequest, setSpaceMenu, switchSpace],
  );

  const renameSpace = useCallback(
    (id: string, name: string | null) => {
      if (name === '') {
        // Double-click: start editing.
        setRenamingSpace(id);
        return;
      }
      setRenamingSpace(null);
      const clean = name?.replace(/\s+/g, ' ').trim();
      if (!clean) return;
      window.easel.spaces.rename(id, clean);
      setSpaces((current) =>
        current.map((space) => (space.id === id ? { ...space, name: clean } : space)),
      );
    },
    [setRenamingSpace],
  );

  // Autosave shortly after the board or camera changes, and right away when the window closes.
  useEffect(() => {
    if (!loaded) return;
    const timer = setTimeout(() => {
      const id = loadedSpace.current;
      if (id) window.easel.board.save(toStoredBoard(id, board.tiles, camera));
    }, 400);
    return () => clearTimeout(timer);
  }, [loaded, board.tiles, camera]);

  useEffect(() => {
    if (!loaded) return;
    window.addEventListener('pagehide', flushSave);
    return () => window.removeEventListener('pagehide', flushSave);
  }, [loaded, flushSave]);

  // Fit the starting tiles once the viewport size is known.
  useEffect(() => {
    if (hasFitted.current || viewport.width === 0) return;
    hasFitted.current = true;
    fitBoard(false);
  }, [viewport.width, fitBoard]);

  // Wheel: pan with plain scroll / trackpad, zoom with Ctrl (also trackpad pinch).
  // Registered natively because React's onWheel is passive and cannot preventDefault.
  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      // The board stays still behind an expanded tile.
      if (latest.current.expandedId) return;
      const anchor = toLocal(event.clientX, event.clientY);
      const lineScale = event.deltaMode === 1 ? 16 : 1;
      if (event.ctrlKey || event.metaKey) {
        const factor = Math.exp(-event.deltaY * lineScale * 0.0015);
        glideZoomBy(anchor, factor);
      } else {
        const dx = (event.shiftKey ? event.deltaY : event.deltaX) * lineScale;
        const dy = (event.shiftKey ? 0 : event.deltaY) * lineScale;
        // A scroll takes over from any camera glide still running (zoom to fit, leaving
        // focus), which would otherwise carry on and undo it.
        stopCamera();
        setCamera((current) => panBy(current, { x: -dx, y: -dy }));
      }
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [toLocal, glideZoomBy, stopCamera]);

  // Events from live pages.
  useEffect(() => {
    const offOpen = tilesApi.onOpenRequest(({ parentId, url, background }) => {
      const parent = latest.current.board.tiles.find((tile) => tile.id === parentId);
      if (!parent) return;
      const rect = placeBeside(
        parent,
        { width: parent.width, height: parent.height },
        latest.current.board.tiles,
      );
      const id = crypto.randomUUID();
      // The child grows out of its parent and moves beside it; its page is shown once it lands.
      setArrivals((current) => new Map(current).set(id, parent));
      setTimeout(() => {
        setArrivals((current) => {
          if (!current.has(id)) return current;
          const next = new Map(current);
          next.delete(id);
          return next;
        });
      }, ARRIVAL_MS);
      dispatch({ type: 'addTile', tile: { id, title: 'New tile', url, parentId, ...rect } });
      if (background) {
        // Ctrl/Cmd-click, middle-click: the source keeps selection (and its page keeps focus).
        dispatch({ type: 'select', ids: [parentId] });
      } else if (latest.current.expandedId === parentId) {
        // A foreground link from an expanded tile: show where the new tile went.
        restoreExpanded();
      }
    });
    const offFocus = tilesApi.onFocused((id) => {
      lastPagePress.current = { id, at: Date.now() };
      dispatch({ type: 'select', ids: [id] });
      if (latest.current.expandedId !== id) dispatch({ type: 'bringToFront', ids: [id] });
    });
    const offZoom = tilesApi.onZoomRequest((direction) => {
      // Ctrl+wheel over an expanded page must not zoom the board hidden behind it.
      if (latest.current.expandedId) return;
      zoomBy(direction === 'in' ? 1.1 : 1 / 1.1);
    });
    const offEscape = tilesApi.onEscape((id) => {
      if (latest.current.expandedId === id) restoreExpanded();
    });
    return () => {
      offOpen();
      offFocus();
      offZoom();
      offEscape();
    };
  }, [tilesApi, zoomBy, restoreExpanded]);

  // App shortcuts, from the shell UI or forwarded from a focused page.
  const runShortcut = useCallback(
    (action: ShortcutAction, fromTileId: string | null) => {
      const { board: currentBoard } = latest.current;
      const selectedId =
        currentBoard.selectedIds.length === 1 ? currentBoard.selectedIds[0] : undefined;
      const targetId = fromTileId ?? selectedId ?? null;
      const target = currentBoard.tiles.find((tile) => tile.id === targetId);

      switch (action) {
        case 'palette':
          setDownloadsOpen(false);
          setPaletteOpen((open) => !open);
          return;
        case 'newTile':
          addTileAtScreen(viewportCenter());
          return;
        case 'closeTile':
          if (target) dispatch({ type: 'removeTiles', ids: [target.id] });
          return;
        case 'find':
          if (target?.url) {
            dispatch({ type: 'select', ids: [target.id] });
            setFindTileId(target.id);
          }
          return;
        case 'focusAddress':
          if (target) {
            dispatch({ type: 'select', ids: [target.id] });
            requestAnimationFrame(() =>
              document
                .querySelector<HTMLInputElement>(`.tile[data-tile-id="${target.id}"] .tile__input`)
                ?.focus(),
            );
          }
          return;
        case 'reload':
          if (target?.url) tilesApi.reload(target.id);
          return;
        case 'back':
          if (target) tilesApi.goBack(target.id);
          return;
        case 'forward':
          if (target) tilesApi.goForward(target.id);
          return;
        case 'devtools':
          if (target?.url) tilesApi.toggleDevtools(target.id);
          return;
        case 'zoomIn':
          zoomBy(1.25);
          return;
        case 'zoomOut':
          zoomBy(0.8);
          return;
        case 'zoomReset':
          resetZoom();
          return;
        case 'zoomFit':
          zoomToFit();
          return;
        default: {
          // space1 ... space9
          const space = latest.current.spaces[Number(action.slice(5)) - 1];
          if (space) switchSpace(space.id);
        }
      }
    },
    [
      addTileAtScreen,
      resetZoom,
      setDownloadsOpen,
      setPaletteOpen,
      switchSpace,
      tilesApi,
      viewportCenter,
      zoomBy,
      zoomToFit,
    ],
  );

  useEffect(() => {
    const offShortcut = tilesApi.onShortcut(({ action, tileId }) => runShortcut(action, tileId));
    const offFind = tilesApi.onFindResult((result) =>
      setFindResults((current) => new Map(current).set(result.id, result)),
    );
    const offPermission = window.easel.permissions.onRequest((request) =>
      setPermissionRequests((current) => [...current, request]),
    );
    const offSettled = window.easel.permissions.onSettled((requestId) =>
      setPermissionRequests((current) => current.filter((r) => r.requestId !== requestId)),
    );
    return () => {
      offShortcut();
      offFind();
      offPermission();
      offSettled();
    };
  }, [tilesApi, runShortcut]);

  const replyToPermission = useCallback((requestId: string, allow: boolean) => {
    window.easel.permissions.reply(requestId, allow);
    setPermissionRequests((current) => current.filter((r) => r.requestId !== requestId));
  }, []);

  const choosePaletteItem = useCallback(
    (choice: PaletteChoice) => {
      setPaletteOpen(false);
      if (choice.kind === 'tile') {
        focusTile(choice.id);
        return;
      }
      const center = screenToCanvas(latest.current.camera, viewportCenter());
      const tile = { ...createTile(center), url: choice.url };
      dispatch({ type: 'addTile', tile });
      dispatch({ type: 'select', ids: [tile.id] });
    },
    [focusTile, setPaletteOpen, viewportCenter],
  );

  // Keyboard shortcuts.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const action = matchShortcut(
        {
          key: event.key,
          ctrl: event.ctrlKey,
          meta: event.metaKey,
          alt: event.altKey,
          shift: event.shiftKey,
        },
        window.easel.platform,
      );
      if (action) {
        event.preventDefault();
        runShortcut(action, null);
        return;
      }
      if (isEditableTarget(event.target)) return;
      const mod = event.ctrlKey || event.metaKey;
      const { board: currentBoard } = latest.current;

      if (event.code === 'Space') {
        event.preventDefault();
        setSpaceHeld(true);
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        dispatch({ type: 'removeTiles', ids: currentBoard.selectedIds });
      } else if (mod && event.key.toLowerCase() === 'a') {
        event.preventDefault();
        dispatch({ type: 'selectAll' });
      } else if (event.key === 'Escape') {
        if (!leaveExpanded() && !leaveFocus()) dispatch({ type: 'clearSelection' });
      } else if (event.key === 'Enter' && currentBoard.selectedIds.length === 1) {
        const [id] = currentBoard.selectedIds;
        if (id) toggleExpand(id);
      } else if (!mod && event.key.toLowerCase() === 'n') {
        addTileAtScreen(viewportCenter());
      } else if (event.shiftKey && event.code === 'Digit1') {
        zoomToFit();
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') setSpaceHeld(false);
    };
    const onBlur = () => setSpaceHeld(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    addTileAtScreen,
    leaveExpanded,
    leaveFocus,
    runShortcut,
    toggleExpand,
    viewportCenter,
    zoomToFit,
  ]);

  function hoverCursor(canvasPoint: Point): string {
    if (spaceHeld) return 'grab';
    if (singleSelected) {
      const handle = handleAt(singleSelected, canvasPoint, HANDLE_TOLERANCE_PX / camera.zoom);
      if (handle) return handleCursor(handle);
    }
    return itemAt(board.tiles, canvasPoint) ? 'move' : 'default';
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    // Moving around by hand leaves focus mode without jumping back later.
    cameraBeforeFocus.current = null;
    // Grabbing the board stops a camera glide where it is.
    stopCamera();
    const screen = toLocal(event.clientX, event.clientY);
    const canvasPoint = screenToCanvas(camera, screen);

    if (event.button === 1 || (event.button === 0 && spaceHeld)) {
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      gesture.current = { kind: 'pan', lastScreen: screen };
      setCursor('grabbing');
      return;
    }
    if (event.button !== 0) return;

    // Resize handles win over whatever is underneath them.
    const handle = singleSelected
      ? handleAt(singleSelected, canvasPoint, HANDLE_TOLERANCE_PX / camera.zoom)
      : undefined;

    // Otherwise buttons and the address bar inside a tile handle their own input.
    const target = event.target instanceof Element ? event.target : null;
    if (!handle && target?.closest('[data-interactive]')) {
      const id = target.closest<HTMLElement>('[data-tile-id]')?.dataset.tileId;
      if (id) {
        dispatch({ type: 'select', ids: [id] });
        dispatch({ type: 'bringToFront', ids: [id] });
      }
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);

    if (singleSelected) {
      if (handle) {
        gesture.current = {
          kind: 'resize',
          id: singleSelected.id,
          handle,
          startCanvas: canvasPoint,
          original: singleSelected,
        };
        return;
      }
    }

    // A tile's floating label is its drag handle (the page itself takes mouse input).
    const labelId = target?.closest<HTMLElement>('[data-label-for]')?.dataset.labelFor;
    const hit =
      (labelId ? board.tiles.find((tile) => tile.id === labelId) : undefined) ??
      itemAt(board.tiles, canvasPoint);
    if (hit) {
      let selection: string[];
      if (event.shiftKey) {
        selection = selectedSet.has(hit.id)
          ? board.selectedIds.filter((id) => id !== hit.id)
          : [...board.selectedIds, hit.id];
      } else {
        selection = selectedSet.has(hit.id) ? board.selectedIds : [hit.id];
      }
      dispatch({ type: 'select', ids: selection });
      dispatch({ type: 'bringToFront', ids: selection });

      const originals: Record<string, Rect> = {};
      for (const tile of board.tiles) {
        if (selection.includes(tile.id)) originals[tile.id] = tile;
      }
      gesture.current = {
        kind: 'move',
        startCanvas: canvasPoint,
        startScreen: screen,
        originals,
        // A label is only ever a handle, so it follows the pointer from the first pixel. Tile
        // bodies keep a small threshold so a click never nudges a tile.
        moved: Boolean(labelId),
      };
      return;
    }

    if (!event.shiftKey) dispatch({ type: 'clearSelection' });
    gesture.current = {
      kind: 'marquee',
      startCanvas: canvasPoint,
      additive: event.shiftKey,
      baseSelection: event.shiftKey ? board.selectedIds : [],
    };
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const screen = toLocal(event.clientX, event.clientY);
    const canvasPoint = screenToCanvas(camera, screen);
    const current = gesture.current;

    if (!current) {
      setCursor(hoverCursor(canvasPoint));
      return;
    }

    switch (current.kind) {
      case 'pan': {
        const delta = { x: screen.x - current.lastScreen.x, y: screen.y - current.lastScreen.y };
        current.lastScreen = screen;
        setCamera((cam) => panBy(cam, delta));
        break;
      }
      case 'move': {
        if (!current.moved) {
          const distance = Math.hypot(
            screen.x - current.startScreen.x,
            screen.y - current.startScreen.y,
          );
          if (distance < DRAG_THRESHOLD_PX) return;
          current.moved = true;
        }
        const delta = {
          x: canvasPoint.x - current.startCanvas.x,
          y: canvasPoint.y - current.startCanvas.y,
        };
        if (delta.x === 0 && delta.y === 0) return;
        const rects: Record<string, Rect> = {};
        for (const [id, rect] of Object.entries(current.originals)) {
          rects[id] = translateRect(rect, delta);
        }
        dispatch({ type: 'setRects', rects });
        break;
      }
      case 'resize': {
        const delta = {
          x: canvasPoint.x - current.startCanvas.x,
          y: canvasPoint.y - current.startCanvas.y,
        };
        dispatch({
          type: 'setRects',
          rects: {
            [current.id]: resizeRect(current.original, current.handle, delta, MIN_TILE_SIZE),
          },
        });
        break;
      }
      case 'marquee': {
        const area = rectFromPoints(current.startCanvas, canvasPoint);
        setMarquee(area);
        const hits = itemsInRect(board.tiles, area).map((tile) => tile.id);
        const ids = current.additive ? [...new Set([...current.baseSelection, ...hits])] : hits;
        dispatch({ type: 'select', ids });
        break;
      }
    }
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    gesture.current = null;
    setMarquee(null);
    const screen = toLocal(event.clientX, event.clientY);
    setCursor(hoverCursor(screenToCanvas(camera, screen)));
  }

  function handleDoubleClick(event: ReactMouseEvent<HTMLDivElement>) {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('[data-interactive]')) return;
    const screen = toLocal(event.clientX, event.clientY);
    const labelId = target?.closest<HTMLElement>('[data-label-for]')?.dataset.labelFor;
    const hit = labelId ?? itemAt(board.tiles, screenToCanvas(camera, screen))?.id;
    if (hit) {
      dispatch({ type: 'select', ids: [hit] });
      toggleExpand(hit);
    } else {
      addTileAtScreen(screen);
    }
  }

  // ----- Links dragged out of a page onto the canvas -----
  // A link dragged out of a page reaches the shell as an ordinary HTML drag (checked on Windows:
  // dragenter/dragover/drop with text/uri-list), so no page code is involved. Only the type list
  // is readable until the drop; the address itself is checked when it lands.
  const dragSession = useRef<{ startedAt: number; idle: ReturnType<typeof setTimeout> | null }>({
    startedAt: 0,
    idle: null,
  });

  const endLinkDrag = useCallback(() => {
    const session = dragSession.current;
    if (session.idle !== null) clearTimeout(session.idle);
    session.idle = null;
    session.startedAt = 0;
    setDropPreview(null);
  }, []);

  /** The blank-canvas point under a link drag, or null where a drop is not allowed. */
  function linkDropPoint(event: ReactDragEvent<HTMLElement>): Point | null {
    if (!loaded || expandedId || !carriesLink([...event.dataTransfer.types])) return null;
    const point = screenToCanvas(camera, toLocal(event.clientX, event.clientY));
    return itemAt(board.tiles, point) ? null : point;
  }

  function handleDragOver(event: ReactDragEvent<HTMLDivElement>) {
    if (!carriesLink([...event.dataTransfer.types])) return;
    const session = dragSession.current;
    if (session.startedAt === 0) session.startedAt = Date.now();
    if (session.idle !== null) clearTimeout(session.idle);
    session.idle = setTimeout(endLinkDrag, DRAG_IDLE_MS);
    const point = linkDropPoint(event);
    if (!point) {
      event.dataTransfer.dropEffect = 'none';
      if (dropPreview) setDropPreview(null);
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    const next = dropRect(point);
    if (!dropPreview || dropPreview.x !== next.x || dropPreview.y !== next.y) setDropPreview(next);
  }

  function handleDragLeave(event: ReactDragEvent<HTMLDivElement>) {
    const to = event.relatedTarget;
    if (!(to instanceof Node) || !event.currentTarget.contains(to)) endLinkDrag();
  }

  function handleDrop(event: ReactDragEvent<HTMLDivElement>) {
    event.preventDefault();
    const point = linkDropPoint(event);
    const startedAt = dragSession.current.startedAt || Date.now();
    endLinkDrag();
    const url = point ? droppedUrl(event.dataTransfer) : null;
    if (!point || !url) return;
    // Dragged out of a page on this board: the new tile is that page's child. The page that
    // started the drag knows (see main/page-probe.ts); the page pressed last is the fallback.
    const press = lastPagePress.current;
    const pressed =
      press && press.at <= startedAt && startedAt - press.at < DRAG_SOURCE_MS ? press.id : null;
    const rect = dropRect(point);
    const space = loadedSpace.current;
    void tilesApi
      .dragSource(url)
      .catch(() => null)
      .then((dragged) => {
        if (loadedSpace.current !== space) return; // switched spaces meanwhile
        const tiles = latest.current.board.tiles;
        const parentId = [dragged, pressed].find(
          (id) => id && tiles.some((candidate) => candidate.id === id),
        );
        const tile: Tile = { id: crypto.randomUUID(), title: 'New tile', url, ...rect };
        if (parentId) tile.parentId = parentId;
        dispatch({ type: 'addTile', tile });
      });
  }

  // Nowhere else in the shell accepts drops, and a drop must never navigate the shell.
  useEffect(() => {
    const refuse = (event: DragEvent) => {
      if (event.defaultPrevented) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'none';
    };
    window.addEventListener('dragover', refuse);
    window.addEventListener('drop', refuse);
    return () => {
      window.removeEventListener('dragover', refuse);
      window.removeEventListener('drop', refuse);
    };
  }, []);

  const gridStep = GRID_SIZE * camera.zoom;
  const showGrid = gridStep >= 8;

  const menuSpace = spaceMenu ? spaces.find((space) => space.id === spaceMenu.id) : undefined;

  return (
    <div className="app">
      {/*
        The window moves by its top edge. This strip is drawn under everything: the system finds
        drag areas by their style, not their stacking, and whatever is clickable up there (a
        tile, a prompt, the controls) opts out with app-region: no-drag.
      */}
      <div className="drag-region" data-platform={window.easel.platform} aria-hidden />
      <div
        ref={containerRef}
        className="canvas"
        // Until the space's board has loaded, nothing on the canvas can be changed: a tile made
        // now would be wiped when the saved board arrives.
        inert={!loaded}
        data-ready={loaded ? 'true' : undefined}
        style={{
          cursor: spaceHeld && cursor !== 'grabbing' ? 'grab' : cursor,
          backgroundImage: showGrid ? undefined : 'none',
          backgroundSize: `${gridStep}px ${gridStep}px`,
          backgroundPosition: `${-camera.x * camera.zoom}px ${-camera.y * camera.zoom}px`,
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        onContextMenu={(event) => event.preventDefault()}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <div
          className="world"
          style={{
            transform: `translate(${-camera.x * camera.zoom}px, ${-camera.y * camera.zoom}px) scale(${camera.zoom})`,
          }}
        >
          <TrailsLayer tiles={board.tiles} zoom={camera.zoom} />
          {renderOrder.map((id) => {
            const tile = tilesById.get(id);
            // The expanded tile is drawn in the layer above instead (same page, same view).
            return tile && tile.id !== expandedId ? (
              <TileView
                key={tile.id}
                tile={tile}
                page={pages.get(tile.id)}
                selected={selectedSet.has(tile.id)}
                pageHidden={hiddenPages.has(tile.id) || hibernated.has(tile.id)}
                snapshot={snapshots.get(tile.id)}
                hibernated={hibernated.has(tile.id)}
                finding={findTileId === tile.id}
                findResult={findResults.get(tile.id)}
                stackIndex={stacking.get(tile.id) ?? 0}
                commands={commands}
                arriveFrom={arrivals.get(tile.id)}
              />
            ) : null;
          })}
          {dropPreview && (
            <div
              className="drop-preview"
              aria-hidden
              style={{
                transform: `translate(${dropPreview.x}px, ${dropPreview.y}px)`,
                width: dropPreview.width,
                height: dropPreview.height,
              }}
            >
              <span className="drop-preview__text" style={{ fontSize: 13 / camera.zoom }}>
                Open link here
              </span>
            </div>
          )}
        </div>
        <TileLabels
          camera={camera}
          tiles={board.tiles}
          pages={pages}
          selectedIds={board.selectedIds}
          hidden={expandedId ? new Set([...arrivingIds, expandedId]) : arrivingIds}
          onToggleExpand={commands.toggleExpand}
        />
        <SelectionOverlay
          camera={camera}
          selected={selectedTiles.filter((tile) => tile.id !== expandedId)}
          showHandles={selectedTiles.length === 1 && !expandedId}
          marquee={marquee}
        />
        {board.tiles.length === 0 && (
          <div className="empty-hint">
            <span className="empty-hint__title">An empty board</span>
            <span>
              Double-click anywhere, or press <kbd className="kbd">N</kbd>, to add a tile.
            </span>
          </div>
        )}
        {expandedTile && presentation && (
          // Pointer and wheel input stop here: nothing behind an expanded tile reacts.
          <div
            className="expanded-layer"
            onPointerDown={(event) => event.stopPropagation()}
            onDoubleClick={(event) => {
              event.stopPropagation();
              const target = event.target instanceof Element ? event.target : null;
              if (target?.closest('.tile__bar') && !target.closest('[data-interactive]')) {
                restoreExpanded();
              }
            }}
          >
            <div
              className="expanded-scrim"
              style={{ opacity: expandState.progress }}
              onPointerDown={() => restoreExpanded()}
            />
            <TileView
              tile={expandedTile}
              page={pages.get(expandedTile.id)}
              selected={false}
              pageHidden={!expandState.settled || hiddenPages.has(expandedTile.id)}
              snapshot={snapshots.get(expandedTile.id)}
              hibernated={hibernated.has(expandedTile.id)}
              finding={findTileId === expandedTile.id}
              findResult={findResults.get(expandedTile.id)}
              stackIndex={0}
              commands={commands}
              presentation={presentation}
              expanded={expandState.open}
            />
          </div>
        )}
      </div>
      {/* Same box as the canvas, so prompts use canvas-local coordinates. */}
      <div className="canvas-overlay">
        <PermissionPrompts
          camera={camera}
          tiles={board.tiles}
          requests={permissionRequests}
          onReply={replyToPermission}
        />
      </div>
      {/*
        Shell controls float over the canvas in small islands. Native pages always paint above
        HTML, so a page under an island steps back to its snapshot (see chromeRects).
      */}
      <div
        className="chrome"
        data-platform={window.easel.platform}
        data-expanded={expandState.id ? 'true' : undefined}
      >
        <div ref={spacesIsland} className="chrome__top">
          <SpacesBar
            spaces={spaces}
            activeId={spaceId}
            renamingId={renamingSpace}
            onSwitch={switchSpace}
            onCreate={createSpace}
            onMenu={openSpaceMenu}
            onDelete={askDeleteSpace}
            onRename={renameSpace}
          />
        </div>
        <div ref={tabsIsland} className="chrome__left">
          <TileRail
            tiles={renderOrder.flatMap((id) => tilesById.get(id) ?? [])}
            pages={pages}
            selectedIds={board.selectedIds}
            hibernated={hibernated}
            expandedId={expandedId}
            onFocus={focusTile}
            onAdd={() => addTileAtScreen(viewportCenter())}
            onClose={(id) => dispatch({ type: 'removeTiles', ids: [id] })}
          />
        </div>
        <div ref={boardIsland} className="chrome__bottom-start">
          <Toolbar
            zoom={camera.zoom}
            tileCount={board.tiles.length}
            onZoomIn={() => zoomBy(1.25)}
            onZoomOut={() => zoomBy(0.8)}
            onResetZoom={resetZoom}
            onZoomToFit={zoomToFit}
            canZoomIn={camera.zoom < clampZoom(Infinity)}
            canZoomOut={camera.zoom > clampZoom(0)}
          />
        </div>
        <div ref={appIsland} className="chrome__bottom-end">
          <UpdateBanner />
          <div className="island island--row">
            <button
              type="button"
              className="icon-button command-trigger"
              onClick={() => {
                setDownloadsOpen(false);
                setPaletteOpen(true);
              }}
              aria-label="Search tiles or open a site"
              title={`Search tiles or open a site (${window.easel.platform === 'darwin' ? '⌘K' : 'Ctrl K'})`}
            >
              <Icon name="search" />
            </button>
            <Downloads
              open={downloadsOpen}
              onOpenChange={(open) => {
                setDownloadsOpen(open);
                if (open) setPaletteOpen(false);
              }}
            />
            <ThemeToggle />
          </div>
        </div>
      </div>
      {paletteOpen && (
        <CommandPalette
          tiles={board.tiles}
          snapshots={snapshots}
          onChoose={choosePaletteItem}
          onClose={() => setPaletteOpen(false)}
        />
      )}
      {menuSpace && spaceMenu && (
        <SpaceMenu
          space={menuSpace}
          anchor={spaceMenu}
          canDelete={spaces.length > 1}
          onIcon={(icon) => setSpaceIcon(menuSpace.id, icon)}
          onColor={(color) => setSpaceColor(menuSpace.id, color)}
          onRename={() => {
            setSpaceMenu(null);
            setRenamingSpace(menuSpace.id);
          }}
          onDelete={() => askDeleteSpace(menuSpace.id)}
          onClose={closeSpaceMenu}
        />
      )}
      {confirmRequest && (
        <ConfirmDialog request={confirmRequest} onClose={() => setConfirmRequest(null)} />
      )}
    </div>
  );
}
