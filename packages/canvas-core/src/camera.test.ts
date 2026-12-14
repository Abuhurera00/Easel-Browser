import { describe, expect, it } from 'vitest';
import {
  canvasToScreen,
  clampZoom,
  DEFAULT_CAMERA,
  fitRect,
  MAX_ZOOM,
  MIN_ZOOM,
  panBy,
  screenToCanvas,
  visibleCanvasRect,
  zoomAt,
} from './camera';

describe('camera', () => {
  it('round-trips screen and canvas coordinates', () => {
    const camera = { x: 120, y: -40, zoom: 2.5 };
    const screen = { x: 333, y: 77 };
    const back = canvasToScreen(camera, screenToCanvas(camera, screen));
    expect(back.x).toBeCloseTo(screen.x);
    expect(back.y).toBeCloseTo(screen.y);
  });

  it('pans opposite to the drag direction in canvas space', () => {
    const camera = panBy({ x: 0, y: 0, zoom: 2 }, { x: 100, y: 50 });
    expect(camera).toEqual({ x: -50, y: -25, zoom: 2 });
  });

  it('keeps the anchor point fixed while zooming', () => {
    const anchor = { x: 400, y: 300 };
    const before = screenToCanvas(DEFAULT_CAMERA, anchor);
    const zoomed = zoomAt(DEFAULT_CAMERA, anchor, 3);
    const after = screenToCanvas(zoomed, anchor);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it('clamps zoom', () => {
    expect(clampZoom(100)).toBe(MAX_ZOOM);
    expect(clampZoom(0)).toBe(MIN_ZOOM);
  });

  it('fits a rect inside the viewport', () => {
    const viewport = { width: 1000, height: 800 };
    const rect = { x: 500, y: 500, width: 2000, height: 1000 };
    const camera = fitRect(rect, viewport, 0);
    const visible = visibleCanvasRect(camera, viewport);
    expect(visible.x).toBeLessThanOrEqual(rect.x + 1e-9);
    expect(visible.y).toBeLessThanOrEqual(rect.y + 1e-9);
    expect(visible.x + visible.width).toBeGreaterThanOrEqual(rect.x + rect.width - 1e-9);
    expect(visible.y + visible.height).toBeGreaterThanOrEqual(rect.y + rect.height - 1e-9);
  });
});
