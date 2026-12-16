import { memo } from 'react';
import { canvasToScreen, rectsIntersect, type Camera, type Tile } from '@easel/canvas-core';
import type { TilePageState } from '../../shared/ipc';
import { Favicon } from './Favicon';
import { Icon } from './Icons';

interface TileLabelsProps {
  camera: Camera;
  tiles: readonly Tile[];
  pages: ReadonlyMap<string, TilePageState>;
  selectedIds: readonly string[];
  /** Tiles whose label is not shown right now (expanded, or still arriving). */
  hidden: ReadonlySet<string>;
  onToggleExpand(id: string): void;
}

/** Gap between a label and the top edge of its tile, in screen pixels. */
const LABEL_GAP = 4;
const LABEL_HEIGHT = 24;

/** Widest a label gets, in screen pixels (titles are cut short beyond it). */
const LABEL_MAX_WIDTH = 260;

/**
 * Tiles whose label would sit on a tile drawn above them. Labels float over every tile, so a
 * label under another tile would read as that tile's; it is left out instead (the rail and the
 * tile itself still name it).
 */
export function coveredLabels(tiles: readonly Tile[], zoom: number): Set<string> {
  const covered = new Set<string>();
  tiles.forEach((tile, index) => {
    const label = {
      x: tile.x,
      y: tile.y - (LABEL_HEIGHT + LABEL_GAP) / zoom,
      width: Math.min(tile.width, LABEL_MAX_WIDTH / zoom),
      height: LABEL_HEIGHT / zoom,
    };
    for (let above = index + 1; above < tiles.length; above += 1) {
      const other = tiles[above];
      if (other && rectsIntersect(label, other)) {
        covered.add(tile.id);
        return;
      }
    }
  });
  return covered;
}

function hostOf(url: string | undefined): string {
  if (!url) return '';
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}

/**
 * Favicon + title just above each tile, in screen pixels so it stays readable and usable at
 * any zoom. It is the tile's drag handle; its Expand button works even when the tile's own bar
 * is too small to hit.
 */
export const TileLabels = memo(function TileLabels({
  camera,
  tiles,
  pages,
  selectedIds,
  hidden,
  onToggleExpand,
}: TileLabelsProps) {
  const selected = new Set(selectedIds);
  const covered = coveredLabels(tiles, camera.zoom);
  return (
    <div className="overlay">
      {tiles.map((tile) => {
        if (hidden.has(tile.id)) return null;
        // A selected tile keeps its label (and drag handle) even when another tile covers it.
        if (covered.has(tile.id) && !selected.has(tile.id)) return null;
        const page = pages.get(tile.id);
        const origin = canvasToScreen(camera, tile);
        const width = tile.width * camera.zoom;
        if (width < 40) return null;
        const title = page?.title || tile.title;
        const host = hostOf(page?.url || tile.url);
        return (
          <div
            key={tile.id}
            className="tile-label"
            data-label-for={tile.id}
            data-selected={selected.has(tile.id) ? 'true' : undefined}
            title="Drag to move · double-click to expand"
            style={{
              transform: `translate(${origin.x}px, ${origin.y - LABEL_HEIGHT - LABEL_GAP}px)`,
              maxWidth: Math.max(40, Math.min(width, LABEL_MAX_WIDTH)),
            }}
          >
            <Favicon
              src={page?.faviconUrl ?? tile.faviconUrl}
              className="tile-label__icon"
              fallback={<span className="tile-label__icon tile-label__icon--empty" />}
            />
            <span className="tile-label__title">{title}</span>
            {host && width >= 160 && <span className="tile-label__host">{host}</span>}
            {page?.loading && <span className="tile-label__spinner" aria-label="Loading" />}
            {width >= 120 && (
              <button
                type="button"
                className="tile-label__action"
                data-interactive
                aria-label="Expand"
                title="Expand (Enter)"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onToggleExpand(tile.id)}
              >
                <Icon name="expand" size={14} />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
});
