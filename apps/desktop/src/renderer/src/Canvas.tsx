import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  boardReducer,
  clampZoom,
  DEFAULT_CAMERA,
  DEFAULT_TILE_SIZE,
  fitRect,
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
  zoomAt,
  type BoardState,
  type Camera,
  type Point,
  type Rect,
  type ResizeHandle,
  type Tile,
} from '@easel/canvas-core';
import { DEFAULT_BOARD_ID, type StoredBoard } from '../../shared/board';
import { TrailsLayer } from './TrailsLayer';
import { useCameraAnimation } from './useCameraAnimation';
import { TileView, type TileCommands } from './TileView';
import { TileLabels } from './TileLabels';
import { useLiveTiles } from './useLiveTiles';
import { SelectionOverlay } from './SelectionOverlay';
import { Toolbar } from './Toolbar';
import { useViewportSize } from './useViewportSize';

const GRID_SIZE = 32;
/** Grab distance for resize handles, in screen pixels. */
const HANDLE_TOLERANCE_PX = 6;
/** Movement below this (screen pixels) counts as a click, not a drag. */
const DRAG_THRESHOLD_PX = 3;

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

function toStoredBoard(tiles: readonly Tile[], camera: Camera): StoredBoard {
  return {
    id: DEFAULT_BOARD_ID,
    name: 'Home',
    camera: { x: camera.x, y: camera.y, zoom: camera.zoom },
    tiles: tiles.map((tile) => ({
      id: tile.id,
      title: tile.title,
      url: tile.url ?? null,
      parentId: tile.parentId ?? null,
      faviconUrl: tile.faviconUrl ?? null,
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
  const viewport = useViewportSize(containerRef);
  const [board, dispatch] = useReducer(boardReducer, undefined, initialBoard);
  const [camera, setCamera] = useState<Camera>(DEFAULT_CAMERA);
  const [marquee, setMarquee] = useState<Rect | null>(null);
  const [cursor, setCursor] = useState('default');
  const [spaceHeld, setSpaceHeld] = useState(false);
  const gesture = useRef<Gesture | null>(null);
  const hasFitted = useRef(false);

  // Latest values for event handlers that are registered once.
  const latest = useRef({ board, camera, viewport });
  useLayoutEffect(() => {
    latest.current = { board, camera, viewport };
  });

  const tilesApi = window.easel.tiles;
  const { pages, snapshots, layouts, hibernated, restore } = useLiveTiles(
    board.tiles,
    camera,
    viewport,
    dispatch,
  );
  const animateCamera = useCameraAnimation(setCamera);
  /** Camera to return to when leaving focus mode. */
  const cameraBeforeFocus = useRef<Camera | null>(null);

  const focusTile = useCallback(
    (id: string) => {
      const { board: currentBoard, camera: currentCamera, viewport: size } = latest.current;
      const tile = currentBoard.tiles.find((candidate) => candidate.id === id);
      if (!tile || size.width === 0) return;
      cameraBeforeFocus.current ??= currentCamera;
      dispatch({ type: 'select', ids: [id] });
      dispatch({ type: 'bringToFront', ids: [id] });
      // Fill the window, keeping room for the floating label above the tile.
      const target = fitRect({ ...tile, y: tile.y - 30, height: tile.height + 30 }, size, 16);
      animateCamera(currentCamera, target);
    },
    [animateCamera],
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
      focus: (id) => focusTile(id),
    }),
    [tilesApi, focusTile],
  );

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

  const zoomToFit = useCallback(() => {
    const { board: currentBoard, viewport: size } = latest.current;
    const bounds = rectUnion(currentBoard.tiles);
    if (!bounds || size.width === 0) return;
    setCamera(fitRect(bounds, size, 64));
  }, []);

  const zoomBy = useCallback(
    (factor: number) => {
      setCamera((current) => zoomAt(current, viewportCenter(), current.zoom * factor));
    },
    [viewportCenter],
  );

  const resetZoom = useCallback(() => {
    setCamera((current) => zoomAt(current, viewportCenter(), 1));
  }, [viewportCenter]);

  const addTileAtScreen = useCallback((screen: Point) => {
    const center = screenToCanvas(latest.current.camera, screen);
    dispatch({ type: 'addTile', tile: createTile(center) });
  }, []);

  // Load the saved board once at startup. Nothing is saved until this has finished, so an
  // empty first render can never overwrite real data.
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void window.easel.board.load().then((saved) => {
      if (cancelled) return;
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
        return tile;
      });
      dispatch({ type: 'replaceBoard', tiles });
      restore(
        tiles.filter((tile) => tile.url).map((tile) => tile.id),
        saved.snapshots,
      );
      setCamera(saved.camera);
      hasFitted.current = true;
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [restore]);

  // Autosave shortly after the board or camera changes, and right away when the window closes.
  useEffect(() => {
    if (!loaded) return;
    const timer = setTimeout(
      () => window.easel.board.save(toStoredBoard(board.tiles, camera)),
      400,
    );
    return () => clearTimeout(timer);
  }, [loaded, board.tiles, camera]);

  useEffect(() => {
    if (!loaded) return;
    const flush = () => {
      const { board: currentBoard, camera: currentCamera } = latest.current;
      window.easel.board.saveNow(toStoredBoard(currentBoard.tiles, currentCamera));
    };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, [loaded]);

  // Fit the starting tiles once the viewport size is known.
  useEffect(() => {
    if (hasFitted.current || viewport.width === 0) return;
    hasFitted.current = true;
    zoomToFit();
  }, [viewport.width, zoomToFit]);

  // Wheel: pan with plain scroll / trackpad, zoom with Ctrl (also trackpad pinch).
  // Registered natively because React's onWheel is passive and cannot preventDefault.
  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const anchor = toLocal(event.clientX, event.clientY);
      const lineScale = event.deltaMode === 1 ? 16 : 1;
      if (event.ctrlKey || event.metaKey) {
        const factor = Math.exp(-event.deltaY * lineScale * 0.0015);
        setCamera((current) => zoomAt(current, anchor, current.zoom * factor));
      } else {
        const dx = (event.shiftKey ? event.deltaY : event.deltaX) * lineScale;
        const dy = (event.shiftKey ? 0 : event.deltaY) * lineScale;
        setCamera((current) => panBy(current, { x: -dx, y: -dy }));
      }
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [toLocal]);

  // Events from live pages.
  useEffect(() => {
    const offOpen = tilesApi.onOpenRequest(({ parentId, url }) => {
      const parent = latest.current.board.tiles.find((tile) => tile.id === parentId);
      if (!parent) return;
      const rect = placeBeside(
        parent,
        { width: parent.width, height: parent.height },
        latest.current.board.tiles,
      );
      dispatch({
        type: 'addTile',
        tile: { id: crypto.randomUUID(), title: 'New tile', url, parentId, ...rect },
      });
    });
    const offFocus = tilesApi.onFocused((id) => {
      dispatch({ type: 'select', ids: [id] });
      dispatch({ type: 'bringToFront', ids: [id] });
    });
    const offZoom = tilesApi.onZoomRequest((direction) =>
      zoomBy(direction === 'in' ? 1.1 : 1 / 1.1),
    );
    return () => {
      offOpen();
      offFocus();
      offZoom();
    };
  }, [tilesApi, zoomBy]);

  // Keyboard shortcuts.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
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
        if (!leaveFocus()) dispatch({ type: 'clearSelection' });
      } else if (event.key === 'Enter' && currentBoard.selectedIds.length === 1) {
        const [id] = currentBoard.selectedIds;
        if (id) focusTile(id);
      } else if (!mod && event.key.toLowerCase() === 'n') {
        addTileAtScreen(viewportCenter());
      } else if (event.shiftKey && event.code === 'Digit1') {
        zoomToFit();
      } else if (mod && event.key === '0') {
        event.preventDefault();
        resetZoom();
      } else if (mod && (event.key === '=' || event.key === '+')) {
        event.preventDefault();
        zoomBy(1.25);
      } else if (mod && event.key === '-') {
        event.preventDefault();
        zoomBy(0.8);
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
  }, [addTileAtScreen, focusTile, leaveFocus, resetZoom, viewportCenter, zoomBy, zoomToFit]);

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
        moved: false,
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
    if (hit) focusTile(hit);
    else addTileAtScreen(screen);
  }

  const gridStep = GRID_SIZE * camera.zoom;
  const showGrid = gridStep >= 8;

  return (
    <div className="app">
      <div
        ref={containerRef}
        className="canvas"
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
      >
        <div
          className="world"
          style={{
            transform: `translate(${-camera.x * camera.zoom}px, ${-camera.y * camera.zoom}px) scale(${camera.zoom})`,
          }}
        >
          <TrailsLayer tiles={board.tiles} />
          {board.tiles.map((tile) => (
            <TileView
              key={tile.id}
              tile={tile}
              page={pages.get(tile.id)}
              selected={selectedSet.has(tile.id)}
              pageHidden={hiddenPages.has(tile.id) || hibernated.has(tile.id)}
              snapshot={snapshots.get(tile.id)}
              hibernated={hibernated.has(tile.id)}
              commands={commands}
            />
          ))}
        </div>
        <TileLabels camera={camera} tiles={board.tiles} pages={pages} />
        <SelectionOverlay
          camera={camera}
          selected={selectedTiles}
          showHandles={selectedTiles.length === 1}
          marquee={marquee}
        />
        {board.tiles.length === 0 && (
          <div className="empty-hint">Double-click anywhere or press N to add a tile.</div>
        )}
      </div>
      <Toolbar
        zoom={camera.zoom}
        tileCount={board.tiles.length}
        onAddTile={() => addTileAtScreen(viewportCenter())}
        onZoomIn={() => zoomBy(1.25)}
        onZoomOut={() => zoomBy(0.8)}
        onResetZoom={resetZoom}
        onZoomToFit={zoomToFit}
        canZoomIn={camera.zoom < clampZoom(Infinity)}
        canZoomOut={camera.zoom > clampZoom(0)}
      />
    </div>
  );
}
