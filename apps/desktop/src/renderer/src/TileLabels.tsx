import { memo } from 'react';
import { canvasToScreen, type Camera, type Tile } from '@easel/canvas-core';
import type { TilePageState } from '../../shared/ipc';

interface TileLabelsProps {
  camera: Camera;
  tiles: readonly Tile[];
  pages: ReadonlyMap<string, TilePageState>;
}

function hostOf(url: string | undefined): string {
  if (!url) return '';
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}

/** Favicon + title floating above each tile, in screen pixels so it stays readable at any zoom. */
export const TileLabels = memo(function TileLabels({ camera, tiles, pages }: TileLabelsProps) {
  return (
    <div className="overlay">
      {tiles.map((tile) => {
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
            title="Drag to move, double-click to focus"
            style={{ transform: `translate(${origin.x}px, ${origin.y - 26}px)`, maxWidth: width }}
          >
            {(page?.faviconUrl ?? tile.faviconUrl) ? (
              <img className="tile-label__icon" src={page?.faviconUrl ?? tile.faviconUrl} alt="" />
            ) : (
              <span className="tile-label__icon tile-label__icon--empty" />
            )}
            <span className="tile-label__title">{title}</span>
            {host && <span className="tile-label__host">{host}</span>}
            {page?.loading && <span className="tile-label__spinner" aria-label="Loading" />}
          </div>
        );
      })}
    </div>
  );
});
