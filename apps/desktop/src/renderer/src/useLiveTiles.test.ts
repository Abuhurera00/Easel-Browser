import { describe, expect, it } from 'vitest';
import type { Tile } from '@easel/canvas-core';
import { computeLayouts } from './useLiveTiles';

const tile = (id: string, x: number): Tile => ({
  id,
  title: id,
  url: `https://example.com/${id}`,
  x,
  y: 0,
  width: 400,
  height: 300,
});
const camera = { x: 0, y: 0, zoom: 1 };
const viewport = { width: 1600, height: 900 };

describe('computeLayouts', () => {
  it('shows pages that are on screen and uncovered', () => {
    const layouts = computeLayouts([tile('a', 0), tile('b', 600)], camera, viewport);
    expect(layouts.map((layout) => layout.visible)).toEqual([true, true]);
  });

  it('hides every page while suspended (an overlay is open or the camera is animating)', () => {
    const layouts = computeLayouts([tile('a', 0), tile('b', 600)], camera, viewport, true);
    expect(layouts.every((layout) => !layout.visible)).toBe(true);
  });

  it('hides only the pages under shell UI such as a permission prompt', () => {
    const prompt = { x: 650, y: 100, width: 200, height: 44 };
    const layouts = computeLayouts([tile('a', 0), tile('b', 600)], camera, viewport, false, [
      prompt,
    ]);
    expect(layouts.map((layout) => [layout.id, layout.visible])).toEqual([
      ['a', true],
      ['b', false],
    ]);
  });
});
