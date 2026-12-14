import { memo } from 'react';
import type { Tile } from '@easel/canvas-core';

interface TileViewProps {
  tile: Tile;
  selected: boolean;
}

/** One tile, drawn in canvas units inside the transformed world layer. */
export const TileView = memo(function TileView({ tile, selected }: TileViewProps) {
  return (
    <div
      className={selected ? 'tile tile--selected' : 'tile'}
      data-tile-id={tile.id}
      style={{
        transform: `translate(${tile.x}px, ${tile.y}px)`,
        width: tile.width,
        height: tile.height,
      }}
    >
      <div className="tile__bar">
        <span className="tile__title">{tile.title}</span>
      </div>
      <div className="tile__body" />
    </div>
  );
});
