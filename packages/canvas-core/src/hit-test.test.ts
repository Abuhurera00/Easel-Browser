import { describe, expect, it } from 'vitest';
import { handleAt, itemAt, itemsInRect } from './hit-test';

const back = { id: 'back', x: 0, y: 0, width: 100, height: 100 };
const front = { id: 'front', x: 50, y: 50, width: 100, height: 100 };

describe('hit-test', () => {
  it('returns the topmost item', () => {
    expect(itemAt([back, front], { x: 75, y: 75 })?.id).toBe('front');
    expect(itemAt([back, front], { x: 10, y: 10 })?.id).toBe('back');
    expect(itemAt([back, front], { x: 500, y: 500 })).toBeUndefined();
  });

  it('finds items overlapping an area', () => {
    const ids = itemsInRect([back, front], { x: 120, y: 120, width: 10, height: 10 }).map(
      (item) => item.id,
    );
    expect(ids).toEqual(['front']);
  });

  it('detects corners before edges', () => {
    const rect = { x: 0, y: 0, width: 100, height: 50 };
    expect(handleAt(rect, { x: 1, y: 1 }, 4)).toBe('nw');
    expect(handleAt(rect, { x: 102, y: 52 }, 4)).toBe('se');
    expect(handleAt(rect, { x: 50, y: -3 }, 4)).toBe('n');
    expect(handleAt(rect, { x: 99, y: 25 }, 4)).toBe('e');
    expect(handleAt(rect, { x: 50, y: 25 }, 4)).toBeUndefined();
    expect(handleAt(rect, { x: 200, y: 25 }, 4)).toBeUndefined();
  });
});
