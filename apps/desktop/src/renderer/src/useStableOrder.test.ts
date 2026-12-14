import { describe, expect, it } from 'vitest';
import { mergeOrder } from './useStableOrder';

describe('mergeOrder', () => {
  it('keeps existing positions when ids are reordered', () => {
    expect(mergeOrder(['a', 'b', 'c'], ['c', 'a', 'b'])).toEqual(['a', 'b', 'c']);
  });

  it('drops removed ids and appends new ones', () => {
    expect(mergeOrder(['a', 'b', 'c'], ['d', 'c', 'a'])).toEqual(['a', 'c', 'd']);
  });
});
