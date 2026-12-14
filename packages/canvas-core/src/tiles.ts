import type { Rect } from './geometry';

/** A tile is one item on the canvas. Position and size are in canvas units. */
export interface Tile extends Rect {
  id: string;
  title: string;
}

export const MIN_TILE_SIZE = { width: 160, height: 100 } as const;
export const DEFAULT_TILE_SIZE = { width: 480, height: 320 } as const;
