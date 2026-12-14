import { memo } from 'react';
import type { Tile } from '@easel/canvas-core';
import type { TilePageState } from '../../shared/ipc';
import { Favicon } from './Favicon';

interface TileRailProps {
  /** Tiles in a stable order (the order they were created in). */
  tiles: readonly Tile[];
  pages: ReadonlyMap<string, TilePageState>;
  selectedIds: readonly string[];
  hibernated: ReadonlySet<string>;
  onFocus(id: string): void;
  onAdd(): void;
}

function hostOf(url: string | undefined): string {
  if (!url) return '';
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}

/** Left rail: one button per tile, to jump to it from anywhere on the canvas. */
export const TileRail = memo(function TileRail(props: TileRailProps) {
  const selected = new Set(props.selectedIds);
  return (
    <nav className="rail" aria-label="Tiles">
      <div className="rail__list">
        {props.tiles.map((tile) => {
          const page = props.pages.get(tile.id);
          const icon = page?.faviconUrl ?? tile.faviconUrl;
          const title = page?.title || tile.title || 'New tile';
          const host = hostOf(page?.url || tile.url);
          const classes = ['rail__item'];
          if (selected.has(tile.id)) classes.push('rail__item--selected');
          if (props.hibernated.has(tile.id)) classes.push('rail__item--asleep');
          return (
            <button
              key={tile.id}
              type="button"
              className={classes.join(' ')}
              data-rail-for={tile.id}
              aria-label={host ? `${title}, ${host}` : title}
              aria-current={selected.has(tile.id) ? 'true' : undefined}
              title={host ? `${title}\n${host}` : title}
              onClick={() => props.onFocus(tile.id)}
            >
              <Favicon
                src={icon}
                className="rail__icon"
                fallback={
                  <span className="rail__icon rail__icon--letter" aria-hidden>
                    {(host || title)
                      .replace(/^www\./, '')
                      .charAt(0)
                      .toUpperCase() || '·'}
                  </span>
                }
              />
              {page?.loading && <span className="rail__loading" aria-hidden />}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        className="rail__item rail__add"
        aria-label="New tile"
        title="New tile (N)"
        onClick={props.onAdd}
      >
        +
      </button>
    </nav>
  );
});
