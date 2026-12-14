import { memo } from 'react';
import { trailArrowPath, trailCurve, trailPathData, type Tile } from '@easel/canvas-core';

interface TrailsLayerProps {
  tiles: readonly Tile[];
  /** Camera zoom, to keep arrows and dots the same size on screen. */
  zoom: number;
}

const ARROW_PX = 9;
const DOT_PX = 3.5;
// Stroke widths are set per zoom (not non-scaling-stroke) so the draw-in dash animation works.
const LINE_PX = 1.75;

/** Curved connectors from each tile to the tiles opened from it, drawn under the tiles. */
export const TrailsLayer = memo(function TrailsLayer({ tiles, zoom }: TrailsLayerProps) {
  const byId = new Map(tiles.map((tile) => [tile.id, tile]));
  const trails = tiles.flatMap((child) => {
    const parent = child.parentId ? byId.get(child.parentId) : undefined;
    if (!parent) return [];
    const curve = trailCurve(parent, child);
    return [
      {
        id: child.id,
        d: trailPathData(curve),
        arrow: trailArrowPath(curve, ARROW_PX / zoom),
        start: curve.from,
      },
    ];
  });
  if (trails.length === 0) return null;

  return (
    <svg className="trails" aria-hidden="true">
      {trails.map((trail) => (
        <g key={trail.id} className="trail-group" data-trail-to={trail.id}>
          {/* pathLength lets CSS draw the line in from 0 to 1 when a trail first appears. */}
          <path className="trail" d={trail.d} pathLength={1} strokeWidth={LINE_PX / zoom} />
          <circle
            className="trail__start"
            cx={trail.start.x}
            cy={trail.start.y}
            r={DOT_PX / zoom}
          />
          <path className="trail__arrow" d={trail.arrow} />
        </g>
      ))}
    </svg>
  );
});
