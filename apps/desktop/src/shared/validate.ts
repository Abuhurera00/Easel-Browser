import type { TileLayout, ViewBounds } from './ipc';

/** Runtime checks for IPC payloads. The main process never trusts renderer input. */

export function isTileId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 64;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** A rectangle in window pixels, within sane limits. */
export function isViewBounds(value: unknown): value is ViewBounds {
  if (typeof value !== 'object' || value === null) return false;
  const { x, y, width, height } = value as Record<string, unknown>;
  return (
    [x, y, width, height].every((n) => isFiniteNumber(n) && Math.abs(n) <= 100_000) &&
    (width as number) >= 0 &&
    (height as number) >= 0
  );
}

export function isTileLayout(value: unknown): value is TileLayout {
  if (typeof value !== 'object' || value === null) return false;
  const layout = value as Record<string, unknown>;
  const bounds = layout.bounds as Record<string, unknown> | null | undefined;
  return (
    isTileId(layout.id) &&
    typeof layout.visible === 'boolean' &&
    isFiniteNumber(layout.zoomFactor) &&
    isFiniteNumber(layout.cornerRadius) &&
    (layout.presented === undefined || typeof layout.presented === 'boolean') &&
    (layout.mobile === undefined || typeof layout.mobile === 'boolean') &&
    typeof bounds === 'object' &&
    bounds !== null &&
    isFiniteNumber(bounds.x) &&
    isFiniteNumber(bounds.y) &&
    isFiniteNumber(bounds.width) &&
    isFiniteNumber(bounds.height)
  );
}

export function isTileLayoutList(value: unknown): value is TileLayout[] {
  return Array.isArray(value) && value.length <= 1000 && value.every(isTileLayout);
}
