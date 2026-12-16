import {
  canvasRectToScreen,
  DEFAULT_TILE_SIZE,
  MOBILE_PAGE_WIDTH,
  MOBILE_TILE_SIZE,
  TILE_BAR_HEIGHT,
  type PageView,
  type Camera,
  type Point,
  type Rect,
  type Size,
} from '@easel/canvas-core';

/** Tile frame details shared by the shell and the page views (canvas units). */
export const TILE_RADIUS = 14;
export const TILE_BORDER = 1;

/**
 * Where an expanded tile sits: the canvas area minus a margin, in canvas-local screen pixels.
 * The board behind it does not move.
 */
export function expandedFrame(viewport: Size, view?: PageView, top?: number): Rect {
  const margin = viewport.width < 720 || viewport.height < 480 ? 10 : 20;
  const y = Math.max(margin, top ?? margin);
  const width = Math.max(1, viewport.width - margin * 2);
  const height = Math.max(1, viewport.height - y - margin);
  if (view !== 'mobile') return { x: margin, y, width, height };
  // A mobile page expands to a phone-shaped frame in the middle: at least phone width (so the
  // page is not scaled down), as tall as the window allows.
  const aspect = MOBILE_TILE_SIZE.width / MOBILE_TILE_SIZE.height;
  const phone = Math.min(width, Math.max(MOBILE_PAGE_WIDTH + 2, Math.round(height * aspect)));
  return { x: margin + Math.round((width - phone) / 2), y, width: phone, height };
}

/**
 * A tile drawn outside the board: its top-left corner in screen pixels, its size in tile units
 * and the scale those units are drawn at. Scale 1 is the expanded state; the tile's own place on
 * the board is scale = camera zoom.
 */
export interface Presentation {
  x: number;
  y: number;
  width: number;
  height: number;
  scale: number;
}

/**
 * The tile part way between its place on the board (k = 0) and the expanded frame (k = 1).
 * Position and on-screen size move linearly; scale moves in log space so the chrome grows evenly.
 */
export function presentationAt(tile: Rect, camera: Camera, frame: Rect, k: number): Presentation {
  const from = canvasRectToScreen(camera, tile);
  const t = Math.min(1, Math.max(0, k));
  const lerp = (a: number, b: number) => a + (b - a) * t;
  const scale = Math.exp(lerp(Math.log(camera.zoom), 0));
  return {
    x: lerp(from.x, frame.x),
    y: lerp(from.y, frame.y),
    width: lerp(from.width, frame.width) / scale,
    height: lerp(from.height, frame.height) / scale,
    scale,
  };
}

/** The page area (under the bar, inside the border) of a presented tile, in screen pixels. */
export function presentedPageBounds(presentation: Presentation): Rect {
  const { x, y, width, height, scale } = presentation;
  return {
    x: x + TILE_BORDER * scale,
    y: y + TILE_BAR_HEIGHT * scale,
    width: Math.max(0, (width - TILE_BORDER * 2) * scale),
    height: Math.max(0, (height - TILE_BAR_HEIGHT - TILE_BORDER) * scale),
  };
}

export function easeOutCubic(t: number): number {
  return 1 - (1 - t) ** 3;
}

/** True when the user asked the system for less motion. */
export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Longest URL accepted from a drop. */
const MAX_DROPPED_URL = 4096;

/** Does a drag carry a link? Only the type list is readable until the drop itself. */
export function carriesLink(types: readonly string[]): boolean {
  return types.includes('text/uri-list');
}

/**
 * The web address carried by a dropped link: the first entry of text/uri-list, else plain text
 * that is a whole URL. Only http(s) is accepted; anything else (javascript:, file:, data:, ...)
 * returns null.
 */
export function droppedUrl(data: { getData(format: string): string }): string | null {
  const listed = data
    .getData('text/uri-list')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line !== '' && !line.startsWith('#'));
  const candidate = listed ?? data.getData('text/plain').trim();
  if (!candidate || candidate.length > MAX_DROPPED_URL || /\s/.test(candidate)) return null;
  try {
    const url = new URL(candidate);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/** Where a tile dropped at `point` (canvas units) goes: centred on the pointer. */
export function dropRect(point: Point, size: Size = DEFAULT_TILE_SIZE): Rect {
  return {
    x: point.x - size.width / 2,
    y: point.y - size.height / 2,
    width: size.width,
    height: size.height,
  };
}
