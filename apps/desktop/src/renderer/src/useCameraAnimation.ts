import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import type { Camera } from '@easel/canvas-core';

const DURATION_MS = 240;
/** Pages stay hidden a little after the camera stops, while they re-render at the new zoom. */
const SETTLE_MS = 120;

function easeOutCubic(t: number): number {
  return 1 - (1 - t) ** 3;
}

/**
 * Smoothly moves the camera between two positions. Zoom is interpolated in log space so
 * zooming in and out feel equally fast. `animating` is true while it runs (and briefly after),
 * so live pages can be swapped for their snapshots: native page views cannot follow a
 * per-frame zoom change without lagging a frame behind.
 */
export function useCameraAnimation(setCamera: Dispatch<SetStateAction<Camera>>) {
  const frame = useRef<number | null>(null);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [animating, setAnimating] = useState(false);

  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      if (settle.current !== null) clearTimeout(settle.current);
    },
    [],
  );

  const animate = useCallback(
    (from: Camera, to: Camera) => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      if (settle.current !== null) clearTimeout(settle.current);
      setAnimating(true);
      const start = performance.now();
      const logFrom = Math.log(from.zoom);
      const logTo = Math.log(to.zoom);

      // Interpolate the canvas point at the viewport origin's screen-independent form:
      // x/y are canvas coordinates of the top-left corner, which move linearly enough here.
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / DURATION_MS);
        const k = easeOutCubic(t);
        setCamera({
          x: from.x + (to.x - from.x) * k,
          y: from.y + (to.y - from.y) * k,
          zoom: Math.exp(logFrom + (logTo - logFrom) * k),
        });
        if (t < 1) {
          frame.current = requestAnimationFrame(step);
        } else {
          frame.current = null;
          settle.current = setTimeout(() => {
            settle.current = null;
            setAnimating(false);
          }, SETTLE_MS);
        }
      };
      frame.current = requestAnimationFrame(step);
    },
    [setCamera],
  );

  return { animate, animating };
}
