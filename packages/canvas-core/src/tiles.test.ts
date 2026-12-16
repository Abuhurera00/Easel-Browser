import { describe, expect, it } from 'vitest';
import { boardReducer, EMPTY_BOARD } from './board';
import { DESKTOP_PAGE_WIDTH, MOBILE_PAGE_WIDTH, pageScale } from './tiles';

describe('pageScale', () => {
  it('lays a desktop page out at laptop width in a smaller tile', () => {
    expect(pageScale(600, undefined)).toBeCloseTo(600 / DESKTOP_PAGE_WIDTH);
    expect(pageScale(600, 'desktop')).toBeCloseTo(600 / DESKTOP_PAGE_WIDTH);
  });

  it('does not scale a desktop page that already has room', () => {
    expect(pageScale(1600, 'desktop')).toBe(1);
  });

  it('lays a mobile page out at phone width', () => {
    expect(pageScale(MOBILE_PAGE_WIDTH, 'mobile')).toBe(1);
    expect(pageScale(MOBILE_PAGE_WIDTH * 2, 'mobile')).toBe(2);
  });
});

describe('page view on the board', () => {
  it('is set and cleared with updateTile', () => {
    const tile = { id: 't', title: 'T', x: 0, y: 0, width: 100, height: 100 };
    let board = boardReducer(EMPTY_BOARD, { type: 'addTile', tile });
    board = boardReducer(board, { type: 'updateTile', id: 't', patch: { view: 'mobile' } });
    expect(board.tiles[0]?.view).toBe('mobile');
    board = boardReducer(board, { type: 'updateTile', id: 't', patch: { view: 'desktop' } });
    expect(board.tiles[0]).not.toHaveProperty('view');
  });
});
