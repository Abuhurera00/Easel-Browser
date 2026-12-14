import { rectsIntersect, type Rect, type Size } from './geometry';

export const CHILD_GAP = 80;

/**
 * Where to put a tile opened from `parent`: to its right, top-aligned, moving down
 * past anything already there so tiles never land on top of each other.
 */
export function placeBeside(
  parent: Rect,
  size: Size,
  existing: readonly Rect[],
  gap = CHILD_GAP,
): Rect {
  const x = parent.x + parent.width + gap;
  for (let row = 0; row < 500; row += 1) {
    const candidate = { x, y: parent.y + row * (size.height + gap / 2), ...size };
    // Pad the check so siblings keep a visible gap between them.
    const padded = {
      x: candidate.x - gap / 4,
      y: candidate.y - gap / 4,
      width: candidate.width + gap / 2,
      height: candidate.height + gap / 2,
    };
    if (!existing.some((rect) => rectsIntersect(rect, padded))) return candidate;
  }
  return { x, y: parent.y, ...size };
}
