import { useState } from 'react';

/** `previous` with removed ids dropped and new ids appended (in `ids` order). */
export function mergeOrder(previous: readonly string[], ids: readonly string[]): string[] {
  const present = new Set(ids);
  const kept = previous.filter((id) => present.has(id));
  const known = new Set(kept);
  return [...kept, ...ids.filter((id) => !known.has(id))];
}

function sameOrder(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

/**
 * The ids in the order they first appeared, ignoring later reordering. Rendering elements in
 * this order means bringing a tile to front never moves its DOM node, which would cancel a
 * click in progress on it.
 */
export function useStableOrder(ids: readonly string[]): readonly string[] {
  const [order, setOrder] = useState<readonly string[]>(ids);
  const next = mergeOrder(order, ids);
  if (!sameOrder(next, order)) {
    // Adjusting state while rendering is React's recommended way to derive from changed input.
    setOrder(next);
    return next;
  }
  return order;
}
