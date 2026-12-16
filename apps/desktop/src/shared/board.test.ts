import { describe, expect, it } from 'vitest';
import { SPACE_ICONS, spaceIconOr } from './board';

describe('space icons', () => {
  it('keeps a known icon', () => {
    expect(spaceIconOr('music', 3)).toBe('music');
  });

  it('maps emoji saved by earlier builds to a glyph', () => {
    expect(spaceIconOr('🏠', 0)).toBe('home');
    expect(spaceIconOr('💼', 1)).toBe('briefcase');
    expect(spaceIconOr('🚀', 5)).toBe('briefcase');
  });

  it('gives spaces without an icon one by position', () => {
    expect(spaceIconOr('', 0)).toBe('home');
    expect(spaceIconOr(null, 2)).toBe(SPACE_ICONS[2]);
    expect(spaceIconOr('nonsense', SPACE_ICONS.length)).toBe('home');
  });
});
