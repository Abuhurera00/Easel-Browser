import { isAllowedTileUrl } from './url';

/** A tile's back/forward list, as saved to disk. Only addresses and titles are kept. */
export interface TileHistory {
  entries: { url: string; title: string }[];
  index: number;
}

export const MAX_HISTORY_ENTRIES = 50;

/**
 * Clean up a back/forward list before saving or restoring it: keep only web addresses, at most
 * `MAX_HISTORY_ENTRIES` around the current one, and an index that points into the list.
 * Returns undefined when nothing usable is left.
 */
export function sanitizeHistory(value: unknown): TileHistory | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { entries, index } = value as { entries?: unknown; index?: unknown };
  if (!Array.isArray(entries) || typeof index !== 'number' || !Number.isInteger(index)) {
    return undefined;
  }
  const kept: { url: string; title: string; current: boolean }[] = [];
  entries.forEach((entry: unknown, position) => {
    if (typeof entry !== 'object' || entry === null) return;
    const { url, title } = entry as { url?: unknown; title?: unknown };
    if (typeof url !== 'string' || url.length > 8192 || !isAllowedTileUrl(url)) return;
    if (url === 'about:blank') return;
    kept.push({
      url,
      title: typeof title === 'string' ? title.slice(0, 500) : '',
      current: position === index,
    });
  });
  if (kept.length === 0) return undefined;
  let current = kept.findIndex((entry) => entry.current);
  if (current === -1) current = kept.length - 1;
  const start = Math.max(
    0,
    Math.min(current - MAX_HISTORY_ENTRIES + 1, kept.length - MAX_HISTORY_ENTRIES),
  );
  const window = kept.slice(start, start + MAX_HISTORY_ENTRIES);
  return {
    entries: window.map(({ url, title }) => ({ url, title })),
    index: current - start,
  };
}
