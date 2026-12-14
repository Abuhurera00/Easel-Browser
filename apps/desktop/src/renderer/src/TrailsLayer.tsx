import { memo } from 'react';
import { trailCurve, trailPathData, type Tile } from '@easel/canvas-core';

interface TrailsLayerProps {
  tiles: readonly Tile[];
}

/** Curved connectors from each tile to the tiles opened from it, drawn under the tiles. */
export const TrailsLayer = memo(function TrailsLayer({ tiles }: TrailsLayerProps) {
  const byId = new Map(tiles.map((tile) => [tile.id, tile]));
  const trails = tiles.flatMap((child) => {
    const parent = child.parentId ? byId.get(child.parentId) : undefined;
    if (!parent) return [];
    const curve = trailCurve(parent, child);
    return [{ id: child.id, d: trailPathData(curve), end: curve.to, start: curve.from }];
  });
  if (trails.length === 0) return null;

  return (
    <svg className="trails" aria-hidden="true">
      {trails.map((trail) => (
        <g key={trail.id} data-trail-to={trail.id}>
          <path className="trail" d={trail.d} />
          <circle className="trail__end" cx={trail.start.x} cy={trail.start.y} r={4} />
          <circle className="trail__end" cx={trail.end.x} cy={trail.end.y} r={4} />
        </g>
      ))}
    </svg>
  );
});
