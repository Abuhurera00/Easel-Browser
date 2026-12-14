import { describe, expect, it } from 'vitest';
import { boardReducer, EMPTY_BOARD, type BoardState } from './board';
import type { Tile } from './tiles';

function tile(id: string, x = 0): Tile {
  return { id, title: id, x, y: 0, width: 100, height: 100 };
}

function boardWith(...ids: string[]): BoardState {
  return ids.reduce(
    (state, id, index) => boardReducer(state, { type: 'addTile', tile: tile(id, index * 200) }),
    EMPTY_BOARD,
  );
}

describe('boardReducer', () => {
  it('adds a tile on top and selects it', () => {
    const state = boardWith('a', 'b');
    expect(state.tiles.map((t) => t.id)).toEqual(['a', 'b']);
    expect(state.selectedIds).toEqual(['b']);
  });

  it('removes tiles and drops them from the selection', () => {
    const state = boardReducer(boardWith('a', 'b', 'c'), { type: 'selectAll' });
    const next = boardReducer(state, { type: 'removeTiles', ids: ['a', 'c'] });
    expect(next.tiles.map((t) => t.id)).toEqual(['b']);
    expect(next.selectedIds).toEqual(['b']);
  });

  it('updates rects and keeps untouched tiles identical', () => {
    const state = boardWith('a', 'b');
    const next = boardReducer(state, {
      type: 'setRects',
      rects: { a: { x: 5, y: 6, width: 7, height: 8 } },
    });
    expect(next.tiles[0]).toMatchObject({ x: 5, y: 6, width: 7, height: 8 });
    expect(next.tiles[1]).toBe(state.tiles[1]);
  });

  it('returns the same state when nothing changes', () => {
    const state = boardWith('a');
    const [a] = state.tiles;
    expect(boardReducer(state, { type: 'setRects', rects: { a: { ...a! } } })).toBe(state);
    expect(boardReducer(state, { type: 'bringToFront', ids: ['a'] })).toBe(state);
    expect(boardReducer(state, { type: 'select', ids: ['a'] })).toBe(state);
  });

  it('brings tiles to the front keeping their relative order', () => {
    const state = boardWith('a', 'b', 'c', 'd');
    const next = boardReducer(state, { type: 'bringToFront', ids: ['c', 'a'] });
    expect(next.tiles.map((t) => t.id)).toEqual(['b', 'd', 'a', 'c']);
  });

  it('ignores unknown ids when selecting', () => {
    const state = boardWith('a');
    expect(boardReducer(state, { type: 'select', ids: ['a', 'zzz'] }).selectedIds).toEqual(['a']);
  });

  it('replaces the whole board and clears the selection', () => {
    const state = boardReducer(boardWith('a'), { type: 'selectAll' });
    const next = boardReducer(state, { type: 'replaceBoard', tiles: [tile('z')] });
    expect(next.tiles.map((t) => t.id)).toEqual(['z']);
    expect(next.selectedIds).toEqual([]);
  });

  it('clears the selection', () => {
    expect(boardReducer(boardWith('a'), { type: 'clearSelection' }).selectedIds).toEqual([]);
  });

  it('updates a tile title and url', () => {
    const state = boardWith('a', 'b');
    const next = boardReducer(state, {
      type: 'updateTile',
      id: 'a',
      patch: { title: 'Hello', url: 'https://example.com/' },
    });
    expect(next.tiles[0]).toMatchObject({ title: 'Hello', url: 'https://example.com/' });
    expect(next.tiles[1]).toBe(state.tiles[1]);
    expect(boardReducer(next, { type: 'updateTile', id: 'a', patch: { title: 'Hello' } })).toBe(
      next,
    );
    expect(boardReducer(next, { type: 'updateTile', id: 'zzz', patch: { title: 'x' } })).toBe(next);
  });
});
