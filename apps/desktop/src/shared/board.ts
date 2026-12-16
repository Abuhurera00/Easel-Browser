/** A tile as stored on disk and sent between processes. Canvas units. */
export interface StoredTile {
  id: string;
  title: string;
  url: string | null;
  parentId: string | null;
  faviconUrl: string | null;
  /** Page layout: 'desktop' or 'mobile'. */
  view: 'desktop' | 'mobile';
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
  /** The space's icon: one emoji from SPACE_ICONS, drawn by the system's emoji font. */
  icon: SpaceIcon;
}

/**
 * Icons a space can have: names of line glyphs the shell draws on a tile in the space's colour.
 * The first is Home's; new spaces take the next unused one.
 */
export const SPACE_ICONS = [
  'home',
  'briefcase',
  'book',
  'school',
  'palette',
  'pen',
  'code',
  'terminal',
  'music',
  'headphones',
  'camera',
  'film',
  'gamepad',
  'dumbbell',
  'utensils',
  'coffee',
  'bag',
  'wallet',
  'chart',
  'globe',
  'pin',
  'heart',
  'leaf',
  'flask',
] as const;
export type SpaceIcon = (typeof SPACE_ICONS)[number];

export function isSpaceIcon(value: unknown): value is SpaceIcon {
  return typeof value === 'string' && (SPACE_ICONS as readonly string[]).includes(value);
}

/** Emoji icons saved by 0.2.0 builds, mapped to the glyph closest in meaning. */
const LEGACY_ICONS: Record<string, SpaceIcon> = {
  '🏠': 'home',
  '💼': 'briefcase',
  '📚': 'book',
  '🎨': 'palette',
  '🧪': 'flask',
  '✈️': 'globe',
  '🎧': 'headphones',
  '🛠️': 'code',
  '🌱': 'leaf',
  '🎬': 'film',
  '🛒': 'bag',
  '💡': 'pen',
  '🎮': 'gamepad',
  '📷': 'camera',
  '🎵': 'music',
  '🏋️': 'dumbbell',
  '🍳': 'utensils',
  '💰': 'wallet',
  '📈': 'chart',
  '🧠': 'school',
  '🌍': 'globe',
  '❤️': 'heart',
  '⭐': 'heart',
  '🚀': 'briefcase',
};

/** A space's icon, or a stand-in for spaces saved before icons existed. */
export function spaceIconOr(value: unknown, position: number): SpaceIcon {
  if (isSpaceIcon(value)) return value;
  if (typeof value === 'string' && LEGACY_ICONS[value]) return LEGACY_ICONS[value];
  return SPACE_ICONS[position % SPACE_ICONS.length] ?? 'home';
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
