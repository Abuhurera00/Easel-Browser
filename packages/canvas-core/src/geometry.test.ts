import { describe, expect, it } from 'vitest';
import { rectCenter, rectFromPoints, rectsIntersect, rectUnion } from './geometry';

describe('geometry', () => {
  it('builds a rect from corners in any order', () => {
    expect(rectFromPoints({ x: 10, y: 50 }, { x: 0, y: 20 })).toEqual({
      x: 0,
      y: 20,
      width: 10,
      height: 30,
    });
  });

  it('unions rects', () => {
    expect(rectUnion([])).toBeUndefined();
    expect(
      rectUnion([
        { x: 0, y: 0, width: 10, height: 10 },
        { x: 20, y: -5, width: 5, height: 5 },
      ]),
    ).toEqual({ x: 0, y: -5, width: 25, height: 15 });
  });

  it('treats touching edges as not intersecting', () => {
    const a = { x: 0, y: 0, width: 10, height: 10 };
    expect(rectsIntersect(a, { x: 10, y: 0, width: 5, height: 5 })).toBe(false);
    expect(rectsIntersect(a, { x: 9, y: 9, width: 5, height: 5 })).toBe(true);
  });

  it('finds the center', () => {
    expect(rectCenter({ x: 10, y: 20, width: 100, height: 40 })).toEqual({ x: 60, y: 40 });
  });
});
