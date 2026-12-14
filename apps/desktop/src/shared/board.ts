/** A tile as stored on disk and sent between processes. Canvas units. */
export interface StoredTile {
  id: string;
  title: string;
  url: string | null;
  parentId: string | null;
  faviconUrl: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface StoredCamera {
  x: number;
  y: number;
  zoom: number;
}

/** Everything needed to draw one board. Tiles are in draw order (last on top). */
export interface StoredBoard {
  id: string;
  name: string;
  camera: StoredCamera;
  tiles: StoredTile[];
}

/** What the renderer gets at startup. */
export interface LoadedBoard extends StoredBoard {
  /** Snapshot image URL per tile, for tiles that have one on disk. */
  snapshots: Record<string, string>;
}

export const DEFAULT_BOARD_ID = 'default';

/** Colours a space can be marked with (names, so themes can map them to light/dark values). */
export const SPACE_COLORS = ['cobalt', 'green', 'amber', 'red', 'teal', 'slate'] as const;
export type SpaceColor = (typeof SPACE_COLORS)[number];

/** A space is one board; the user switches between them in the bottom bar. */
export interface SpaceInfo {
  id: string;
  name: string;
  color: SpaceColor;
}

export const MAX_SPACE_NAME = 40;

export function isSpaceColor(value: unknown): value is SpaceColor {
  return typeof value === 'string' && (SPACE_COLORS as readonly string[]).includes(value);
}

/** Trim a space name typed by the user; undefined when nothing usable is left. */
export function cleanSpaceName(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const name = value.replace(/\s+/g, ' ').trim().slice(0, MAX_SPACE_NAME);
  return name || undefined;
}

/** Snapshot images are served from this scheme: easel-snapshot://tile/<tile id>?v=<version> */
export const SNAPSHOT_SCHEME = 'easel-snapshot';

export function snapshotUrl(tileId: string, version: number): string {
  return `${SNAPSHOT_SCHEME}://tile/${tileId}?v=${version}`;
}

const TILE_ID = /^[a-z0-9-]{1,64}$/i;

export function isSafeTileId(value: unknown): value is string {
  return typeof value === 'string' && TILE_ID.test(value);
}
