import type { Rect } from './geometry';

/** A tile is one item on the canvas. Position and size are in canvas units. */
export interface Tile extends Rect {
  id: string;
  title: string;
  /** The page this tile shows. Undefined for a new tile that has no address yet. */
  url?: string;
  /** The tile this one was opened from, if any. */
  parentId?: string;
  /** Last known favicon of the page. */
  faviconUrl?: string;
}

/** Height of the tile's top bar (navigation + address) in canvas units. */
export const TILE_BAR_HEIGHT = 40;

export const MIN_TILE_SIZE = { width: 160, height: 100 } as const;
export const DEFAULT_TILE_SIZE = { width: 480, height: 320 } as const;
