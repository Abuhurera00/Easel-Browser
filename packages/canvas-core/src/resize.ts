import type { Point, Rect, Size } from './geometry';
import type { ResizeHandle } from './hit-test';

/**
 * Resize `rect` by dragging `handle` by `delta` (canvas units).
 * The opposite edge stays fixed. The result is never smaller than `minSize`.
 */
export function resizeRect(rect: Rect, handle: ResizeHandle, delta: Point, minSize: Size): Rect {
  let left = rect.x;
  let top = rect.y;
  let right = rect.x + rect.width;
  let bottom = rect.y + rect.height;

  if (handle.includes('w')) left = Math.min(left + delta.x, right - minSize.width);
  if (handle.includes('e')) right = Math.max(right + delta.x, left + minSize.width);
  if (handle.includes('n')) top = Math.min(top + delta.y, bottom - minSize.height);
  if (handle.includes('s')) bottom = Math.max(bottom + delta.y, top + minSize.height);

  return { x: left, y: top, width: right - left, height: bottom - top };
}

export function translateRect(rect: Rect, delta: Point): Rect {
  return { ...rect, x: rect.x + delta.x, y: rect.y + delta.y };
}
