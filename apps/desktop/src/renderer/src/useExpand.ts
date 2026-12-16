import { useCallback, useEffect, useRef, useState } from 'react';
import { easeOutCubic, prefersReducedMotion } from './presentation';

const DURATION_MS = 280;
/** The page stays behind its snapshot a little after the motion ends, while it re-lays out. */
const SETTLE_MS = 120;
/** Longest wait for a fresh snapshot before the animation starts anyway. */
const PREPARE_TIMEOUT_MS = 150;

export interface ExpandState {
  /** The tile shown expanded (or on its way in or out), if any. */
  id: string | null;
  /** 0 = in its place on the board, 1 = expanded. Already eased. */
  progress: number;
  /** Heading to (or at) the expanded state. */
  open: boolean;
  /** Fully expanded and given time to re-render: its live page may show. */
  settled: boolean;
}

const CLOSED: ExpandState = { id: null, progress: 0, open: false, settled: false };

export interface Expand {
  state: ExpandState;
  /** Expand a tile. Another expanded tile is put back at once. */
  expand(id: string): void;
  /** Put the expanded tile back; false if none was expanded. */
  restore(): boolean;
  toggle(id: string): void;
  /** Drop the expanded state without animating (space switch). */
  clear(): void;
  /** The tile that is expanded or about to be. */
  intendedId(): string | null;
}

/**
 * Single-tile expand and restore. Only presentation lives here: the tile's saved geometry, the
 * camera and every other tile stay as they are.
 *
 * `prepare` runs before each animation, while the live page is still on screen, to take a fresh
 * snapshot that stands in for the page during the motion. Requests made while one is pending
 * replace it, and a request made mid-animation reverses it from where it is.
 */
export function useExpand(prepare: (id: string) => Promise<unknown>): Expand {
  const [state, setState] = useState<ExpandState>(CLOSED);
  /** What is on screen: the tile, linear progress t, and where it is heading. */
  const motion = useRef({ id: null as string | null, t: 0, target: 0 });
  /** The latest request, which may still be waiting for `prepare`. */
  const intent = useRef({ id: null as string | null, target: 0 });
  const frame = useRef<number | null>(null);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const token = useRef(0);

  const stop = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    if (settle.current !== null) clearTimeout(settle.current);
    frame.current = null;
    settle.current = null;
  }, []);

  useEffect(() => stop, [stop]);

  const publish = useCallback((settled: boolean) => {
    const { id, t, target } = motion.current;
    setState(id ? { id, progress: easeOutCubic(t), open: target === 1, settled } : CLOSED);
  }, []);

  const run = useCallback(() => {
    stop();
    const duration = prefersReducedMotion() ? 0 : DURATION_MS;
    let last = performance.now();
    const step = (now: number) => {
      const current = motion.current;
      const direction = current.target > current.t ? 1 : -1;
      const delta = duration === 0 ? 1 : Math.max(0, now - last) / duration;
      last = now;
      current.t = Math.min(1, Math.max(0, current.t + direction * delta));
      if (current.t !== current.target) {
        publish(false);
        frame.current = requestAnimationFrame(step);
        return;
      }
      frame.current = null;
      if (current.target === 0) {
        current.id = null;
        publish(false);
        return;
      }
      publish(false);
      settle.current = setTimeout(() => {
        settle.current = null;
        publish(true);
      }, SETTLE_MS);
    };
    // The first frame starts now, so the page is hidden in the same frame the motion begins.
    publish(false);
    frame.current = requestAnimationFrame(step);
  }, [publish, stop]);

  const request = useCallback(
    (id: string, target: 0 | 1) => {
      intent.current = { id: target === 1 ? id : null, target };
      const mine = ++token.current;
      const timeout = new Promise((done) => setTimeout(done, PREPARE_TIMEOUT_MS));
      void Promise.race([prepare(id).catch(() => undefined), timeout]).then(() => {
        if (mine !== token.current) return;
        if (motion.current.id !== id) {
          // A different tile: the previous one goes straight back.
          stop();
          motion.current = { id, t: 0, target };
        } else {
          motion.current.target = target;
        }
        if (motion.current.t === target && target === 0) {
          motion.current.id = null;
          publish(false);
          return;
        }
        run();
      });
    },
    [prepare, publish, run, stop],
  );

  const clear = useCallback(() => {
    token.current += 1;
    stop();
    motion.current = { id: null, t: 0, target: 0 };
    intent.current = { id: null, target: 0 };
    setState(CLOSED);
  }, [stop]);

  const expand = useCallback((id: string) => request(id, 1), [request]);

  const restore = useCallback((): boolean => {
    const id = intent.current.id ?? motion.current.id;
    if (!id || (intent.current.target === 0 && motion.current.target === 0)) return false;
    request(id, 0);
    return true;
  }, [request]);

  const toggle = useCallback(
    (id: string) => {
      if (intent.current.id === id && intent.current.target === 1) restore();
      else expand(id);
    },
    [expand, restore],
  );

  const intendedId = useCallback(() => intent.current.id, []);

  return { state, expand, restore, toggle, clear, intendedId };
}
