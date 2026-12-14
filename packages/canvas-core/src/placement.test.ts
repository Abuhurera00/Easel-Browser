import { describe, expect, it } from 'vitest';
import { rectsIntersect } from './geometry';
import { CHILD_GAP, placeBeside } from './placement';

const parent = { x: 0, y: 0, width: 400, height: 300 };
const size = { width: 400, height: 300 };

describe('placeBeside', () => {
  it('places the first child to the right, top-aligned', () => {
    expect(placeBeside(parent, size, [parent])).toEqual({
      x: 400 + CHILD_GAP,
      y: 0,
      ...size,
    });
  });

  it('stacks further children below without overlap', () => {
    const first = placeBeside(parent, size, [parent]);
    const second = placeBeside(parent, size, [parent, first]);
    const third = placeBeside(parent, size, [parent, first, second]);
    expect(second.x).toBe(first.x);
    expect(second.y).toBeGreaterThan(first.y + first.height);
    expect(third.y).toBeGreaterThan(second.y + second.height);
    expect(rectsIntersect(first, second)).toBe(false);
    expect(rectsIntersect(second, third)).toBe(false);
  });
});
