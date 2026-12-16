/**
 * A tiny listener the app adds to each tile page, in an isolated world of its own: the page's
 * scripts cannot see or change it, and it cannot see theirs. It only notes two things the
 * shell needs and Chromium does not report:
 *
 * - whether the page handled an Escape key press itself (closed its own menu or dialog), so
 *   Escape leaves an expanded tile only when the page did not use it;
 * - when a drag last started in the page and what it carried, so a link dropped on the canvas
 *   knows which tile it came from.
 */

/** Isolated world id for the probe (any number not used by Electron's own worlds). */
export const PROBE_WORLD = 1201;

export const PROBE_SCRIPT = `(() => {
  if (globalThis.__easelProbe) return;
  const probe = { escapes: 0, escapeHandled: false, dragAt: 0, dragUrl: '' };
  globalThis.__easelProbe = probe;
  addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    probe.escapes += 1;
    probe.escapeHandled = event.defaultPrevented;
  });
  addEventListener('dragstart', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const link = target && target.closest('a[href]');
    const image = target && target.closest('img[src]');
    probe.dragAt = Date.now();
    probe.dragUrl = link ? link.href : image ? image.src : '';
  }, true);
})()`;

export const PROBE_READ =
  'globalThis.__easelProbe ? JSON.stringify(globalThis.__easelProbe) : null';

export interface ProbeState {
  escapes: number;
  escapeHandled: boolean;
  dragAt: number;
  dragUrl: string;
}

/** Parse what PROBE_READ returned; anything malformed counts as no probe. */
export function parseProbe(value: unknown): ProbeState | null {
  if (typeof value !== 'string' || value.length > 10_000) return null;
  try {
    const data = JSON.parse(value) as Record<string, unknown>;
    if (
      typeof data.escapes !== 'number' ||
      typeof data.escapeHandled !== 'boolean' ||
      typeof data.dragAt !== 'number' ||
      typeof data.dragUrl !== 'string'
    ) {
      return null;
    }
    return {
      escapes: data.escapes,
      escapeHandled: data.escapeHandled,
      dragAt: data.dragAt,
      dragUrl: data.dragUrl,
    };
  } catch {
    return null;
  }
}

/**
 * Whether an Escape press should leave the expanded tile: yes unless the page saw the key and
 * handled it. A page without the probe (still loading) gives the key back to the app; a page
 * that stopped the key from reaching the window counts as having handled it.
 */
export function escapeLeavesExpanded(state: ProbeState | null, escapesBefore: number): boolean {
  if (!state) return true;
  if (state.escapes <= escapesBefore) return false;
  return !state.escapeHandled;
}

/** How long after a drag starts a drop on the canvas still counts as coming from it. */
export const DRAG_SOURCE_MS = 60_000;

/**
 * Of the tiles' probe states, the one a dropped URL most likely came from: the most recent
 * drag that carried this exact URL, else the most recent drag at all.
 */
export function pickDragSource(
  candidates: readonly { id: string; state: ProbeState | null }[],
  url: string,
  now: number,
): string | null {
  const recent = candidates.filter(
    (candidate): candidate is { id: string; state: ProbeState } =>
      candidate.state !== null &&
      candidate.state.dragAt > 0 &&
      now - candidate.state.dragAt <= DRAG_SOURCE_MS,
  );
  const newest = (list: typeof recent) =>
    list.reduce<(typeof recent)[number] | null>(
      (best, candidate) => (!best || candidate.state.dragAt > best.state.dragAt ? candidate : best),
      null,
    );
  const exact = newest(recent.filter((candidate) => candidate.state.dragUrl === url));
  return (exact ?? newest(recent))?.id ?? null;
}
