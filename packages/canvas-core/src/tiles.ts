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
  /** How the page is laid out. Desktop when absent. */
  view?: PageView;
}

/**
 * Desktop pages lay out at least as wide as a laptop screen and are scaled down to fit the
 * tile; mobile pages lay out at phone width (and get a phone user agent).
 */
export type PageView = 'desktop' | 'mobile';

/** Narrowest layout width (CSS pixels) a desktop page gets, however small its tile. */
export const DESKTOP_PAGE_WIDTH = 1200;
/** Layout width (CSS pixels) of a mobile page: a common phone width. */
export const MOBILE_PAGE_WIDTH = 390;

/**
 * How much a page is scaled to fit its tile, before the camera zoom: the page's on-canvas width
 * over its layout width. Below 1 for a desktop page in a tile narrower than a laptop screen.
 */
export function pageScale(pageWidth: number, view: PageView | undefined): number {
  if (pageWidth <= 0) return 1;
  const layoutWidth =
    view === 'mobile' ? MOBILE_PAGE_WIDTH : Math.max(pageWidth, DESKTOP_PAGE_WIDTH);
  return pageWidth / layoutWidth;
}

/** Height of the tile's top bar (navigation + address) in canvas units. */
export const TILE_BAR_HEIGHT = 40;

export const MIN_TILE_SIZE = { width: 160, height: 100 } as const;
export const DEFAULT_TILE_SIZE = { width: 800, height: 560 } as const;
/** A tile switched to mobile view takes a phone's shape: its page is exactly phone width. */
export const MOBILE_TILE_SIZE = { width: 392, height: 760 } as const;
