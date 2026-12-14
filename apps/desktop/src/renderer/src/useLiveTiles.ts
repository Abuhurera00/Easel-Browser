import { useCallback, useEffect, useLayoutEffect, useRef, useState, type Dispatch } from 'react';
import {
  canvasRectToScreen,
  coveredIds,
  rectsIntersect,
  TILE_BAR_HEIGHT,
  type BoardAction,
  type Camera,
  type Rect,
  type Size,
  type Tile,
} from '@easel/canvas-core';
import type { TileLayout, TilePageState } from '../../shared/ipc';

/** Below this canvas zoom the live page is hidden; Chromium cannot zoom pages out further. */
export const MIN_LIVE_ZOOM = 0.25;
const TILE_RADIUS = 12;
const TILE_BORDER = 1;
const HIBERNATE_CHECK_MS = 1_000;

/** The live-page area of a tile in canvas units: everything under the bar, inside the border. */
export function pageRect(tile: Tile) {
  return {
    x: tile.x + TILE_BORDER,
    y: tile.y + TILE_BAR_HEIGHT,
    width: tile.width - TILE_BORDER * 2,
    height: tile.height - TILE_BAR_HEIGHT - TILE_BORDER,
  };
}

/** How long a waking page may stay hidden behind its snapshot while it loads. */
const WAKE_TIMEOUT_MS = 5000;

/**
 * Where each page tile would be shown and whether it can be live right now.
 * A page is live only when it is on screen, zoomed in far enough, and not covered by a tile
 * drawn above it (native pages always paint over the canvas, so a covered page shows its
 * snapshot instead).
 */
export function computeLayouts(
  tiles: readonly Tile[],
  camera: Camera,
  viewport: Size,
  /** Hide every page, e.g. while a shell overlay that pages would cover is open. */
  suspended = false,
  /** Screen areas showing shell UI (e.g. prompts); pages under them are hidden. */
  obstacles: readonly Rect[] = [],
): TileLayout[] {
  const screenArea = { x: 0, y: 0, width: viewport.width, height: viewport.height };
  const covered = coveredIds(tiles, pageRect);
  return tiles
    .filter((tile) => tile.url)
    .map((tile) => {
      const bounds = canvasRectToScreen(camera, pageRect(tile));
      const visible =
        !suspended &&
        camera.zoom >= MIN_LIVE_ZOOM &&
        viewport.width > 0 &&
        bounds.width > 0 &&
        bounds.height > 0 &&
        !covered.has(tile.id) &&
        !obstacles.some((obstacle) => rectsIntersect(bounds, obstacle)) &&
        rectsIntersect(bounds, screenArea);
      return {
        id: tile.id,
        bounds,
        zoomFactor: camera.zoom,
        cornerRadius: (TILE_RADIUS - TILE_BORDER) * camera.zoom,
        visible,
      };
    });
}

export interface LiveTiles {
  pages: ReadonlyMap<string, TilePageState>;
  snapshots: ReadonlyMap<string, string>;
  layouts: TileLayout[];
  /** Tiles whose page is currently unloaded to save memory. */
  hibernated: ReadonlySet<string>;
  /**
   * Start these tiles asleep (e.g. restored from disk) with the given snapshots, so they load
   * only when they come into view instead of all at once.
   */
  restore(ids: readonly string[], snapshots: Readonly<Record<string, string>>): void;
}

/**
 * Keeps the main process's page views in sync with the board:
 * creates views for pages that are (or just became) visible, unloads pages that stayed hidden
 * too long or exceed the warm budget, pushes layout every time the canvas changes, and collects
 * page state and snapshots coming back.
 */
export function useLiveTiles(
  tiles: readonly Tile[],
  camera: Camera,
  viewport: Size,
  dispatch: Dispatch<BoardAction>,
  suspended = false,
  obstacles: readonly Rect[] = [],
): LiveTiles {
  const api = window.easel.tiles;
  const { hibernateAfterMs, maxWarmTiles } = window.easel.config;

  /** Tiles that currently have a page view in the main process. */
  const created = useRef(new Set<string>());
  /** When each loaded-but-hidden tile was last visible. */
  const hiddenSince = useRef(new Map<string, number>());
  const lastLayout = useRef('');
  const [pages, setPages] = useState<ReadonlyMap<string, TilePageState>>(new Map());
  const [snapshots, setSnapshots] = useState<ReadonlyMap<string, string>>(new Map());
  const [hibernated, setHibernated] = useState<ReadonlySet<string>>(new Set());
  /**
   * Pages that have finished loading since their view was made. A page that has a snapshot but
   * has not loaded yet (it just woke from sleep) stays hidden, so the snapshot shows instead of
   * a blank page.
   */
  const [loadedOnce, setLoadedOnce] = useState<ReadonlySet<string>>(new Set());
  /** When each page view was made, to stop waiting on a page that loads too slowly. */
  const createdAt = useRef(new Map<string, number>());

  // `wanted` says which pages should be live; `layouts` (sent to main) also keeps waking pages
  // hidden behind their snapshots.
  const wanted = computeLayouts(tiles, camera, viewport, suspended, obstacles);
  const layouts = wanted.map((layout) =>
    layout.visible && snapshots.has(layout.id) && !loadedOnce.has(layout.id)
      ? { ...layout, visible: false }
      : layout,
  );
  const latest = useRef({ tiles, layouts });
  useLayoutEffect(() => {
    latest.current = { tiles, layouts };
  });

  // Create views for pages that should be live; destroy views of removed tiles.
  useEffect(() => {
    const visible = new Set(wanted.filter((layout) => layout.visible).map((layout) => layout.id));
    const present = new Set(tiles.map((tile) => tile.id));
    let createdAny = false;

    for (const tile of tiles) {
      if (!tile.url || created.current.has(tile.id)) continue;
      // A brand-new page loads right away; an unloaded one wakes up when it is visible again.
      if (!hibernated.has(tile.id) || visible.has(tile.id)) {
        created.current.add(tile.id);
        api.create(tile.id, tile.url);
        createdAny = true;
        createdAt.current.set(tile.id, Date.now());
      }
    }

    for (const id of [...created.current]) {
      if (present.has(id)) continue;
      created.current.delete(id);
      hiddenSince.current.delete(id);
      createdAt.current.delete(id);
      api.destroy(id);
    }

    // Layout for a new view may have been sent before the view existed; send it again.
    if (createdAny) {
      lastLayout.current = JSON.stringify(latest.current.layouts);
      api.layout(latest.current.layouts);
    }
  }, [api, tiles, wanted, hibernated]);

  // Push layout before paint so pages track the canvas without lag.
  useLayoutEffect(() => {
    const now = Date.now();
    for (const layout of layouts) {
      if (!created.current.has(layout.id)) continue;
      if (layout.visible) hiddenSince.current.delete(layout.id);
      else if (!hiddenSince.current.has(layout.id)) hiddenSince.current.set(layout.id, now);
    }
    const serialized = JSON.stringify(layouts);
    if (serialized === lastLayout.current) return;
    lastLayout.current = serialized;
    api.layout(layouts);
  });

  // Housekeeping once a second: unload pages that stayed hidden too long, keep only a few
  // hidden pages warm, and drop data that belongs to deleted or re-awakened tiles.
  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      const present = new Set(latest.current.tiles.map((tile) => tile.id));
      const prune = <V>(map: ReadonlyMap<string, V>) =>
        [...map.keys()].some((id) => !present.has(id))
          ? new Map([...map].filter(([id]) => present.has(id)))
          : map;
      setPages(prune);
      setSnapshots(prune);

      const hidden = [...hiddenSince.current.entries()]
        .filter(([id]) => created.current.has(id))
        .sort((a, b) => b[1] - a[1]); // most recently hidden first
      const unload = hidden.filter(
        ([, since], index) => index >= maxWarmTiles || now - since >= hibernateAfterMs,
      );
      for (const [id] of unload) {
        created.current.delete(id);
        hiddenSince.current.delete(id);
        createdAt.current.delete(id);
        api.destroy(id);
      }
      // An unloaded page must load again before it replaces its snapshot; one that is still
      // loading after a while is shown anyway.
      const slow = [...createdAt.current]
        .filter(([, since]) => now - since >= WAKE_TIMEOUT_MS)
        .map(([id]) => id);
      setLoadedOnce((current) => {
        const next = new Set(
          [...current].filter((id) => created.current.has(id) && present.has(id)),
        );
        for (const id of slow) next.add(id);
        const same = next.size === current.size && [...next].every((id) => current.has(id));
        return same ? current : next;
      });
      setHibernated((current) => {
        const next = new Set(
          [...current].filter((id) => present.has(id) && !created.current.has(id)),
        );
        for (const [id] of unload) next.add(id);
        const same = next.size === current.size && [...next].every((id) => current.has(id));
        return same ? current : next;
      });
    }, HIBERNATE_CHECK_MS);
    return () => clearInterval(timer);
  }, [api, hibernateAfterMs, maxWarmTiles]);

  // Page state and snapshots from the main process.
  useEffect(() => {
    const offState = api.onState((state) => {
      if (!created.current.has(state.id)) return;
      setPages((current) => new Map(current).set(state.id, state));
      if (!state.loading) {
        setLoadedOnce((current) =>
          current.has(state.id) ? current : new Set(current).add(state.id),
        );
      }
      const patch: { title?: string; url?: string; faviconUrl?: string } = {};
      if (state.title) patch.title = state.title;
      if (state.url && state.url !== 'about:blank') patch.url = state.url;
      if (state.faviconUrl) patch.faviconUrl = state.faviconUrl;
      dispatch({ type: 'updateTile', id: state.id, patch });
    });
    const offSnapshot = api.onSnapshot(({ id, url }) => {
      if (!latest.current.tiles.some((tile) => tile.id === id)) return;
      setSnapshots((current) => new Map(current).set(id, url));
    });
    return () => {
      offState();
      offSnapshot();
    };
  }, [api, dispatch]);

  // A tile that is back on screen is awake even before the next housekeeping tick.
  const visibleIds = new Set(layouts.filter((layout) => layout.visible).map((layout) => layout.id));
  const asleep = new Set([...hibernated].filter((id) => !visibleIds.has(id)));
  const restore = useCallback(
    (ids: readonly string[], restored: Readonly<Record<string, string>>) => {
      setHibernated(new Set(ids));
      setSnapshots(new Map(Object.entries(restored)));
    },
    [],
  );

  return { pages, snapshots, layouts, hibernated: asleep, restore };
}
