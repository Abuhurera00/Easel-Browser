import { Icon } from './Icons';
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
  /** The expanded tile, if any. */
  expandedId: string | null;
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

/** First letter worth showing: of the title, else the host. */
function initial(title: string, host: string): string {
  const text = (title && title !== 'New tile' ? title : host).replace(/^www\./, '');
  return text.match(/[\p{L}\p{N}]/u)?.[0]?.toUpperCase() ?? '·';
}

/**
 * The tab column, floating at the left: one site icon per tile, to jump to it from anywhere on
 * the canvas, and "+" for a new tile. Tiles from the same site are told apart by their tooltip
 * and by the selection ring, which follows the tile in focus.
 */
export const TileRail = memo(function TileRail(props: TileRailProps) {
  const selected = new Set(props.selectedIds);
  return (
    <nav className="island rail" aria-label="Tiles">
      <div className="rail__list">
        {props.tiles.map((tile) => {
          const page = props.pages.get(tile.id);
          const icon = page?.faviconUrl ?? tile.faviconUrl;
          const title = page?.title || tile.title || 'New tile';
          const host = hostOf(page?.url || tile.url);
          const classes = ['rail__item'];
          if (selected.has(tile.id)) classes.push('rail__item--selected');
          if (props.hibernated.has(tile.id)) classes.push('rail__item--asleep');
          if (page?.error) classes.push('rail__item--failed');
          const letter = (
            <span className="rail__letter" aria-hidden>
              {initial(title, host)}
            </span>
          );
          return (
            <button
              key={tile.id}
              type="button"
              className={classes.join(' ')}
              data-rail-for={tile.id}
              aria-label={host ? `${title}, ${host}` : title}
              aria-current={
                props.expandedId === tile.id || selected.has(tile.id) ? 'true' : undefined
              }
              title={host ? `${title}\n${host}` : title}
              onClick={() => props.onFocus(tile.id)}
            >
              <Favicon src={icon} className="rail__icon" fallback={letter} />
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
        <Icon name="plus" size={15} />
      </button>
    </nav>
  );
});
