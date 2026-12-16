import { describe, expect, it } from 'vitest';
import type { StoredBoard } from '../shared/board';
import { Store } from './store';

function board(tiles: StoredBoard['tiles']): StoredBoard {
  return { id: 'default', name: 'Home', camera: { x: 10, y: 20, zoom: 0.5 }, tiles };
}

const tile = (id: string, x = 0): StoredBoard['tiles'][number] => ({
  id,
  title: `Tile ${id}`,
  url: `https://example.com/${id}`,
  parentId: null,
  faviconUrl: null,
  view: 'desktop',
  x,
  y: 0,
  width: 480,
  height: 320,
});

describe('Store', () => {
  it('returns an empty default board when nothing is saved', () => {
    const store = new Store(':memory:');
    expect(store.loadBoard()).toEqual({
      id: 'default',
      name: 'Home',
      camera: { x: 0, y: 0, zoom: 1 },
      tiles: [],
    });
    store.close();
  });

  it('round-trips a board and keeps tile order', () => {
    const store = new Store(':memory:');
    const saved = board([tile('b', 100), { ...tile('a'), parentId: 'b' }]);
    store.saveBoard(saved);
    expect(store.loadBoard()).toEqual(saved);
    store.close();
  });

  it('removes tiles that are no longer present and reports them', () => {
    const store = new Store(':memory:');
    store.saveBoard(board([tile('a'), tile('b')]));
    store.setScroll('a', { x: 0, y: 500 });
    const removed = store.saveBoard(board([tile('b')]));
    expect(removed).toEqual(['a']);
    expect(store.loadBoard().tiles.map((t) => t.id)).toEqual(['b']);
    expect(store.getScroll('a')).toBeUndefined();
    store.close();
  });

  it('records history and searches it by every word, newest first', () => {
    const store = new Store(':memory:');
    store.addVisit('https://en.wikipedia.org/wiki/Easel', 'Easel - Wikipedia', 1);
    store.addVisit('https://example.com/', '', 2);
    store.setVisitTitle('https://example.com/', 'Example Domain');
    store.addVisit('https://en.wikipedia.org/wiki/Easel', '', 3);

    const all = store.searchHistory('');
    expect(all.map((entry) => entry.url)).toEqual([
      'https://en.wikipedia.org/wiki/Easel',
      'https://example.com/',
    ]);
    expect(all[0]).toMatchObject({ title: 'Easel - Wikipedia', visitCount: 2 });
    expect(store.searchHistory('wiki easel').map((entry) => entry.title)).toEqual([
      'Easel - Wikipedia',
    ]);
    expect(store.searchHistory('example DOMAIN')).toHaveLength(1);
    expect(store.searchHistory('nothing-matches')).toHaveLength(0);
    // LIKE wildcards in the query are literal.
    expect(store.searchHistory('%')).toHaveLength(0);
    store.close();
  });

  it('stores a tile back/forward list next to its scroll position', () => {
    const store = new Store(':memory:');
    expect(store.getTileHistory('t1')).toBeUndefined();
    store.setScroll('t1', { x: 0, y: 400 });
    const history = {
      entries: [
        { url: 'https://a.example/', title: 'A' },
        { url: 'https://b.example/', title: 'B' },
      ],
      index: 0,
    };
    store.setTileHistory('t1', history);
    expect(store.getTileHistory('t1')).toEqual(history);
    expect(store.getScroll('t1')).toEqual({ x: 0, y: 400 });
    store.close();
  });

  it('manages spaces: list, create, rename, recolor, delete with their tiles', () => {
    const store = new Store(':memory:');
    expect(store.listSpaces()).toEqual([
      { id: 'default', name: 'Home', color: 'cobalt', icon: 'home' },
    ]);

    const work = store.createSpace('Work', 'green', 'briefcase');
    store.renameSpace(work.id, 'Work stuff');
    store.recolorSpace(work.id, 'amber');
    expect(store.listSpaces().map((space) => [space.name, space.color])).toEqual([
      ['Home', 'cobalt'],
      ['Work stuff', 'amber'],
    ]);

    store.saveBoard({
      id: work.id,
      name: 'ignored',
      camera: { x: 0, y: 0, zoom: 1 },
      tiles: [tile('w1', 0)],
    });
    store.setScroll('w1', { x: 0, y: 10 });
    expect(store.loadBoard(work.id).name).toBe('Work stuff');
    expect(store.tileCount(work.id)).toBe(1);
    expect([...store.allTileIds()]).toEqual(['w1']);

    expect(store.deleteSpace(work.id)).toEqual(['w1']);
    expect(store.getScroll('w1')).toBeUndefined();
    expect(store.listSpaces()).toHaveLength(1);
    // A late save for the deleted space does not bring it back.
    store.saveBoard({
      id: work.id,
      name: 'Work',
      camera: { x: 0, y: 0, zoom: 1 },
      tiles: [tile('w2', 0)],
    });
    expect(store.listSpaces()).toHaveLength(1);

    // Deleting Home (the default space) keeps it deleted, even after a late save.
    const other = store.createSpace('Other', 'teal', 'book');
    store.deleteSpace('default');
    store.saveBoard({ id: 'default', name: 'Home', camera: { x: 0, y: 0, zoom: 1 }, tiles: [] });
    expect(store.listSpaces().map((space) => space.id)).toEqual([other.id]);
    store.close();
  });

  it('stores scroll positions and settings', () => {
    const store = new Store(':memory:');
    store.setScroll('a', { x: 1, y: 2 });
    store.setScroll('a', { x: 3, y: 4 });
    expect(store.getScroll('a')).toEqual({ x: 3, y: 4 });
    store.setSetting('window', { width: 800 });
    expect(store.getSetting('window')).toEqual({ width: 800 });
    expect(store.getSetting('missing')).toBeUndefined();
    store.close();
  });
});
