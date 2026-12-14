import { describe, expect, it } from 'vitest';
import { resizeRect, translateRect } from './resize';

const rect = { x: 100, y: 100, width: 200, height: 100 };
const min = { width: 50, height: 40 };

describe('resizeRect', () => {
  it('grows from the bottom-right corner', () => {
    expect(resizeRect(rect, 'se', { x: 20, y: 10 }, min)).toEqual({
      x: 100,
      y: 100,
      width: 220,
      height: 110,
    });
  });

  it('keeps the opposite edge fixed when dragging the top-left corner', () => {
    expect(resizeRect(rect, 'nw', { x: 30, y: -20 }, min)).toEqual({
      x: 130,
      y: 80,
      width: 170,
      height: 120,
    });
  });

  it('only changes one axis for edge handles', () => {
    expect(resizeRect(rect, 'e', { x: 10, y: 999 }, min)).toEqual({ ...rect, width: 210 });
  });

  it('never shrinks below the minimum size', () => {
    expect(resizeRect(rect, 'nw', { x: 1000, y: 1000 }, min)).toEqual({
      x: 250,
      y: 160,
      width: 50,
      height: 40,
    });
    expect(resizeRect(rect, 'se', { x: -1000, y: -1000 }, min)).toEqual({
      x: 100,
      y: 100,
      width: 50,
      height: 40,
    });
  });
});

describe('translateRect', () => {
  it('moves without resizing', () => {
    expect(translateRect(rect, { x: -10, y: 5 })).toEqual({ ...rect, x: 90, y: 105 });
  });
});
