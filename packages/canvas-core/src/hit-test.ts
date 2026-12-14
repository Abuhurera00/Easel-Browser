import { rectContains, rectsIntersect, type Point, type Rect } from './geometry';

export type ResizeHandle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

export const RESIZE_HANDLES: readonly ResizeHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

/**
 * The topmost item under `point`. Items later in the array are drawn on top.
 */
export function itemAt<T extends Rect>(items: readonly T[], point: Point): T | undefined {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index];
    if (item && rectContains(item, point)) return item;
  }
  return undefined;
}

/** Every item that overlaps `area`. */
export function itemsInRect<T extends Rect>(items: readonly T[], area: Rect): T[] {
  return items.filter((item) => rectsIntersect(item, area));
}

/**
 * Which resize handle of `rect` is under `point`, if any.
 * `tolerance` is how far from an edge still counts, in the same units as the rect.
 * Corners win over edges.
 */
export function handleAt(rect: Rect, point: Point, tolerance: number): ResizeHandle | undefined {
  const left = rect.x;
  const right = rect.x + rect.width;
  const top = rect.y;
  const bottom = rect.y + rect.height;

  const insideX = point.x >= left - tolerance && point.x <= right + tolerance;
  const insideY = point.y >= top - tolerance && point.y <= bottom + tolerance;
  if (!insideX || !insideY) return undefined;

  const nearLeft = Math.abs(point.x - left) <= tolerance;
  const nearRight = Math.abs(point.x - right) <= tolerance;
  const nearTop = Math.abs(point.y - top) <= tolerance;
  const nearBottom = Math.abs(point.y - bottom) <= tolerance;

  if (nearTop && nearLeft) return 'nw';
  if (nearTop && nearRight) return 'ne';
  if (nearBottom && nearLeft) return 'sw';
  if (nearBottom && nearRight) return 'se';
  if (nearTop) return 'n';
  if (nearBottom) return 's';
  if (nearLeft) return 'w';
  if (nearRight) return 'e';
  return undefined;
}

export function handleCursor(handle: ResizeHandle): string {
  switch (handle) {
    case 'n':
    case 's':
      return 'ns-resize';
    case 'e':
    case 'w':
      return 'ew-resize';
    case 'ne':
    case 'sw':
      return 'nesw-resize';
    case 'nw':
    case 'se':
      return 'nwse-resize';
  }
}
