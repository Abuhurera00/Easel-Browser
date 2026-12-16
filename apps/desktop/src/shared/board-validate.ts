import { isSafeTileId, type StoredBoard, type StoredCamera, type StoredTile } from './board';

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const optionalString = (value: unknown, max: number): value is string | null =>
  value === null || (typeof value === 'string' && value.length <= max);

export function isStoredCamera(value: unknown): value is StoredCamera {
  if (typeof value !== 'object' || value === null) return false;
  const camera = value as Record<string, unknown>;
  return finite(camera.x) && finite(camera.y) && finite(camera.zoom) && camera.zoom > 0;
}

export function isStoredTile(value: unknown): value is StoredTile {
  if (typeof value !== 'object' || value === null) return false;
  const tile = value as Record<string, unknown>;
  return (
    isSafeTileId(tile.id) &&
    typeof tile.title === 'string' &&
    tile.title.length <= 1000 &&
    optionalString(tile.url, 8192) &&
    (tile.parentId === null || isSafeTileId(tile.parentId)) &&
    optionalString(tile.faviconUrl, 8192) &&
    (tile.view === 'desktop' || tile.view === 'mobile') &&
    finite(tile.x) &&
    finite(tile.y) &&
    finite(tile.width) &&
    tile.width > 0 &&
    finite(tile.height) &&
    tile.height > 0
  );
}

export function isStoredBoard(value: unknown): value is StoredBoard {
  if (typeof value !== 'object' || value === null) return false;
  const board = value as Record<string, unknown>;
  return (
    isSafeTileId(board.id) &&
    typeof board.name === 'string' &&
    board.name.length <= 200 &&
    isStoredCamera(board.camera) &&
    Array.isArray(board.tiles) &&
    board.tiles.length <= 10_000 &&
    board.tiles.every(isStoredTile)
  );
}
