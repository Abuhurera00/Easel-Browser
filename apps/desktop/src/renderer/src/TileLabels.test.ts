import { describe, expect, it } from 'vitest';
import { coveredLabels } from './TileLabels';

const tile = (id: string, x: number, y: number) => ({
  id,
  title: id,
  x,
  y,
  width: 400,
  height: 300,
});

describe('coveredLabels', () => {
  it('leaves out a label that a tile drawn above it covers', () => {
    // b is drawn after a and sits right on a's label strip.
    const covered = coveredLabels([tile('a', 0, 100), tile('b', 0, -150)], 1);
    expect(covered.has('a')).toBe(true);
    expect(covered.has('b')).toBe(false);
  });

  it('keeps labels with clear space above their tile', () => {
    expect(coveredLabels([tile('a', 0, 100), tile('b', 600, 100)], 1).size).toBe(0);
  });

  it('accounts for zoom: a label is a fixed screen size, so it covers more board when zoomed out', () => {
    const tiles = [tile('a', 0, 100), tile('b', 0, -300)];
    expect(coveredLabels(tiles, 1).has('a')).toBe(false);
    expect(coveredLabels(tiles, 0.25).has('a')).toBe(true);
  });
});
