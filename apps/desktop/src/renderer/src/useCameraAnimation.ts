import { useCallback, useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import type { Camera } from '@easel/canvas-core';

const DURATION_MS = 240;

function easeOutCubic(t: number): number {
  return 1 - (1 - t) ** 3;
}

/**
 * Smoothly moves the camera between two positions. Zoom is interpolated in log space so
 * zooming in and out feel equally fast.
 */
export function useCameraAnimation(setCamera: Dispatch<SetStateAction<Camera>>) {
  const frame = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    },
    [],
  );

  return useCallback(
    (from: Camera, to: Camera) => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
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
        frame.current = t < 1 ? requestAnimationFrame(step) : null;
      };
      frame.current = requestAnimationFrame(step);
    },
    [setCamera],
  );
}
