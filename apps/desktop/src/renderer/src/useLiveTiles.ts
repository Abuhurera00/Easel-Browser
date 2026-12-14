import { useEffect, useLayoutEffect, useRef, useState, type Dispatch } from 'react';
import {
  canvasRectToScreen,
  rectsIntersect,
  TILE_BAR_HEIGHT,
  type BoardAction,
  type Camera,
  type Size,
  type Tile,
} from '@easel/canvas-core';
import type { TileLayout, TilePageState } from '../../shared/ipc';

/** Below this canvas zoom the live page is hidden; Chromium cannot zoom pages out further. */
export const MIN_LIVE_ZOOM = 0.25;
const TILE_RADIUS = 10;
const TILE_BORDER = 1;

/** The live-page area of a tile in canvas units: everything under the bar, inside the border. */
function pageRect(tile: Tile) {
  return {
    x: tile.x + TILE_BORDER,
    y: tile.y + TILE_BAR_HEIGHT,
    width: tile.width - TILE_BORDER * 2,
    height: tile.height - TILE_BAR_HEIGHT - TILE_BORDER,
  };
}

export function computeLayouts(
  tiles: readonly Tile[],
  camera: Camera,
  viewport: Size,
): TileLayout[] {
  const screenArea = { x: 0, y: 0, width: viewport.width, height: viewport.height };
  return tiles
    .filter((tile) => tile.url)
    .map((tile) => {
      const bounds = canvasRectToScreen(camera, pageRect(tile));
      const visible =
        camera.zoom >= MIN_LIVE_ZOOM &&
        viewport.width > 0 &&
        bounds.width > 0 &&
        bounds.height > 0 &&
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

/**
 * Keeps the main process's live page views in sync with the board:
 * creates and destroys views, pushes layout every time the canvas changes,
 * and collects page state (title, URL, favicon, history) coming back.
 */
export function useLiveTiles(
  tiles: readonly Tile[],
  camera: Camera,
  viewport: Size,
  dispatch: Dispatch<BoardAction>,
): { pages: ReadonlyMap<string, TilePageState>; layouts: TileLayout[] } {
  const api = window.easel.tiles;
  const created = useRef(new Set<string>());
  const lastLayout = useRef('');
  const [pages, setPages] = useState<ReadonlyMap<string, TilePageState>>(new Map());
  const layouts = computeLayouts(tiles, camera, viewport);
  const latestLayouts = useRef(layouts);
  useLayoutEffect(() => {
    latestLayouts.current = layouts;
  });

  // Create views for tiles that got a URL, destroy views for removed tiles.
  useEffect(() => {
    const present = new Set<string>();
    let createdAny = false;
    for (const tile of tiles) {
      if (!tile.url) continue;
      present.add(tile.id);
      if (!created.current.has(tile.id)) {
        created.current.add(tile.id);
        api.create(tile.id, tile.url);
        createdAny = true;
      }
    }
    // Layout for a new tile may have been sent before its view existed; send it again.
    if (createdAny) {
      lastLayout.current = JSON.stringify(latestLayouts.current);
      api.layout(latestLayouts.current);
    }
    for (const id of [...created.current]) {
      if (!present.has(id)) {
        created.current.delete(id);
        api.destroy(id);
        setPages((current) => {
          if (!current.has(id)) return current;
          const next = new Map(current);
          next.delete(id);
          return next;
        });
      }
    }
  }, [api, tiles]);

  // Push layout before paint so pages track the canvas without lag.
  useLayoutEffect(() => {
    const serialized = JSON.stringify(layouts);
    if (serialized === lastLayout.current) return;
    lastLayout.current = serialized;
    api.layout(layouts);
  });

  // Page state from the main process.
  useEffect(() => {
    return api.onState((state) => {
      if (!created.current.has(state.id)) return;
      setPages((current) => new Map(current).set(state.id, state));
      const patch: { title?: string; url?: string } = {};
      if (state.title) patch.title = state.title;
      if (state.url && state.url !== 'about:blank') patch.url = state.url;
      dispatch({ type: 'updateTile', id: state.id, patch });
    });
  }, [api, dispatch]);

  return { pages, layouts };
}
