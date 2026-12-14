import { rectsIntersect, type Rect } from './geometry';

/**
 * For items in draw order (last on top), the ids whose `region` is overlapped by any item
 * drawn above them. `region` lets callers test only part of an item (e.g. its page area).
 */
export function coveredIds<T extends Rect & { id: string }>(
  items: readonly T[],
  region: (item: T) => Rect = (item) => item,
): Set<string> {
  const covered = new Set<string>();
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    if (!item) continue;
    const area = region(item);
    for (let above = index + 1; above < items.length; above += 1) {
      const other = items[above];
      if (other && rectsIntersect(area, other)) {
        covered.add(item.id);
        break;
      }
    }
  }
  return covered;
}
