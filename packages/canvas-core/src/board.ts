import type { Rect } from './geometry';
import type { Tile } from './tiles';

/** Everything on one canvas. `tiles` is in draw order: the last tile is on top. */
export interface BoardState {
  tiles: Tile[];
  selectedIds: string[];
}

export type BoardAction =
  | { type: 'addTile'; tile: Tile }
  | { type: 'removeTiles'; ids: readonly string[] }
  | { type: 'setRects'; rects: Readonly<Record<string, Rect>> }
  | {
      type: 'updateTile';
      id: string;
      patch: Partial<Pick<Tile, 'title' | 'url' | 'faviconUrl' | 'view'>>;
    }
  | { type: 'replaceBoard'; tiles: Tile[] }
  | { type: 'bringToFront'; ids: readonly string[] }
  | { type: 'select'; ids: readonly string[] }
  | { type: 'selectAll' }
  | { type: 'clearSelection' };

export const EMPTY_BOARD: BoardState = { tiles: [], selectedIds: [] };

export function boardReducer(state: BoardState, action: BoardAction): BoardState {
  switch (action.type) {
    case 'addTile':
      return { tiles: [...state.tiles, action.tile], selectedIds: [action.tile.id] };

    case 'removeTiles': {
      if (action.ids.length === 0) return state;
      const removed = new Set(action.ids);
      return {
        tiles: state.tiles.filter((tile) => !removed.has(tile.id)),
        selectedIds: state.selectedIds.filter((id) => !removed.has(id)),
      };
    }

    case 'setRects': {
      let changed = false;
      const tiles = state.tiles.map((tile) => {
        const rect = action.rects[tile.id];
        if (!rect) return tile;
        if (
          rect.x === tile.x &&
          rect.y === tile.y &&
          rect.width === tile.width &&
          rect.height === tile.height
        ) {
          return tile;
        }
        changed = true;
        return { ...tile, x: rect.x, y: rect.y, width: rect.width, height: rect.height };
      });
      return changed ? { ...state, tiles } : state;
    }

    case 'updateTile': {
      const index = state.tiles.findIndex((tile) => tile.id === action.id);
      const tile = state.tiles[index];
      if (!tile) return state;
      const changed = (Object.keys(action.patch) as (keyof typeof action.patch)[]).some(
        (key) => action.patch[key] !== undefined && action.patch[key] !== tile[key],
      );
      if (!changed) return state;
      const next: Tile = { ...tile };
      if (action.patch.title !== undefined) next.title = action.patch.title;
      if (action.patch.url !== undefined) next.url = action.patch.url;
      if (action.patch.faviconUrl !== undefined) next.faviconUrl = action.patch.faviconUrl;
      if (action.patch.view !== undefined) {
        if (action.patch.view === 'mobile') next.view = 'mobile';
        else delete next.view;
      }
      const tiles = [...state.tiles];
      tiles[index] = next;
      return { ...state, tiles };
    }

    case 'replaceBoard':
      return { tiles: action.tiles, selectedIds: [] };

    case 'bringToFront': {
      const raise = new Set(action.ids);
      const back = state.tiles.filter((tile) => !raise.has(tile.id));
      const front = state.tiles.filter((tile) => raise.has(tile.id));
      if (front.length === 0) return state;
      const alreadyOnTop = state.tiles.slice(-front.length).every((tile) => raise.has(tile.id));
      return alreadyOnTop ? state : { ...state, tiles: [...back, ...front] };
    }

    case 'select': {
      const existing = new Set(state.tiles.map((tile) => tile.id));
      const ids = [...new Set(action.ids)].filter((id) => existing.has(id));
      return sameIds(ids, state.selectedIds) ? state : { ...state, selectedIds: ids };
    }

    case 'selectAll': {
      const ids = state.tiles.map((tile) => tile.id);
      return sameIds(ids, state.selectedIds) ? state : { ...state, selectedIds: ids };
    }

    case 'clearSelection':
      return state.selectedIds.length === 0 ? state : { ...state, selectedIds: [] };
  }
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}
