import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { clampZoom, zoomAt, type Camera, type Point } from '@easel/canvas-core';
import { easeOutCubic, prefersReducedMotion } from './presentation';

const DURATION_MS = 260;
/** Pages stay hidden a little after the camera stops, while they re-render at the new zoom. */
const SETTLE_MS = 140;
/**
 * How quickly a smooth zoom catches up with its target: the remaining distance halves about
 * every `ZOOM_HALF_LIFE_MS`. Short enough to feel direct, long enough to turn wheel notches
 * into one continuous motion.
 */
const ZOOM_HALF_LIFE_MS = 38;

interface ZoomTarget {
  /** Target zoom, in log space. */
  log: number;
  /** Screen point that stays still while zooming. */
  anchor: Point;
}

/**
 * Moves the camera smoothly.
 *
 * - `animate(from, to)` eases between two cameras (fit, focus, jumps). Zoom is interpolated in
 *   log space so zooming in and out feel equally fast.
 * - `zoomBy(anchor, factor)` / `zoomTo(anchor, zoom)` glide toward a target zoom around a fixed
 *   screen point. Calls while it is moving add up, so a run of wheel notches or pinch events
 *   becomes one continuous zoom instead of a series of jumps.
 *
 * `moving` is true while either runs (and briefly after), so live pages can be swapped for their
 * snapshots: a native page cannot re-render at a new zoom every frame without stuttering.
 */
export function useCameraAnimation(
  setCamera: Dispatch<SetStateAction<Camera>>,
  getCamera: () => Camera,
) {
  const frame = useRef<number | null>(null);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const target = useRef<ZoomTarget | null>(null);
  const [moving, setMoving] = useState(false);

  const cancel = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    if (settle.current !== null) clearTimeout(settle.current);
    frame.current = null;
    settle.current = null;
    target.current = null;
  }, []);

  useEffect(() => cancel, [cancel]);

  const finish = useCallback(() => {
    frame.current = null;
    target.current = null;
    settle.current = setTimeout(() => {
      settle.current = null;
      setMoving(false);
    }, SETTLE_MS);
  }, []);

  /** Stop where it is (e.g. the user grabbed the board). */
  const stop = useCallback(() => {
    if (frame.current === null) return;
    cancel();
    finish();
  }, [cancel, finish]);

  const animate = useCallback(
    (from: Camera, to: Camera) => {
      cancel();
      if (prefersReducedMotion()) {
        setCamera(to);
        return;
      }
      setMoving(true);
      const start = performance.now();
      const logFrom = Math.log(from.zoom);
      const logTo = Math.log(to.zoom);
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / DURATION_MS);
        const k = easeOutCubic(t);
        setCamera({
          x: from.x + (to.x - from.x) * k,
          y: from.y + (to.y - from.y) * k,
          zoom: Math.exp(logFrom + (logTo - logFrom) * k),
        });
        if (t < 1) frame.current = requestAnimationFrame(step);
        else finish();
      };
      frame.current = requestAnimationFrame(step);
    },
    [setCamera, cancel, finish],
  );

  const zoomTo = useCallback(
    (anchor: Point, zoom: number) => {
      const goal = Math.log(clampZoom(zoom));
      if (prefersReducedMotion()) {
        cancel();
        setCamera((current) => zoomAt(current, anchor, Math.exp(goal)));
        return;
      }
      if (settle.current !== null) {
        clearTimeout(settle.current);
        settle.current = null;
      }
      const running = target.current !== null;
      target.current = { log: goal, anchor };
      setMoving(true);
      if (running) return;
      if (frame.current !== null) cancelAnimationFrame(frame.current); // an `animate` run
      let last = performance.now();
      // Tracked here: state updates from a frame callback are applied later, at render.
      let log = Math.log(getCamera().zoom);
      const step = (now: number) => {
        const aim = target.current;
        if (!aim) return;
        const dt = Math.min(64, now - last);
        last = now;
        const keep = 0.5 ** (dt / ZOOM_HALF_LIFE_MS);
        const next = aim.log + (log - aim.log) * keep;
        const done = Math.abs(next - aim.log) < 0.002;
        log = done ? aim.log : next;
        const zoom = Math.exp(log);
        setCamera((current) => zoomAt(current, aim.anchor, zoom));
        if (done) finish();
        else frame.current = requestAnimationFrame(step);
      };
      frame.current = requestAnimationFrame(step);
    },
    [setCamera, getCamera, cancel, finish],
  );

  const zoomBy = useCallback(
    (anchor: Point, factor: number) => {
      const from = target.current ? Math.exp(target.current.log) : getCamera().zoom;
      zoomTo(anchor, from * factor);
    },
    [getCamera, zoomTo],
  );

  return { animate, zoomBy, zoomTo, moving, stop };
}
