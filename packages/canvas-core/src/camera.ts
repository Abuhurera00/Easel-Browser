import type { Point, Rect, Size } from './geometry';

/**
 * The camera describes which part of the infinite canvas is visible.
 * (x, y) is the canvas point shown at the top-left of the viewport.
 * zoom is screen pixels per canvas unit.
 */
export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 4;

export const DEFAULT_CAMERA: Camera = { x: 0, y: 0, zoom: 1 };

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

export function screenToCanvas(camera: Camera, point: Point): Point {
  return {
    x: point.x / camera.zoom + camera.x,
    y: point.y / camera.zoom + camera.y,
  };
}

export function canvasToScreen(camera: Camera, point: Point): Point {
  return {
    x: (point.x - camera.x) * camera.zoom,
    y: (point.y - camera.y) * camera.zoom,
  };
}

export function canvasRectToScreen(camera: Camera, rect: Rect): Rect {
  const topLeft = canvasToScreen(camera, rect);
  return {
    ...topLeft,
    width: rect.width * camera.zoom,
    height: rect.height * camera.zoom,
  };
}

/** Pan by a delta measured in screen pixels. */
export function panBy(camera: Camera, deltaScreen: Point): Camera {
  return {
    ...camera,
    x: camera.x - deltaScreen.x / camera.zoom,
    y: camera.y - deltaScreen.y / camera.zoom,
  };
}

/** Zoom to `nextZoom` while keeping the canvas point under `anchorScreen` fixed on screen. */
export function zoomAt(camera: Camera, anchorScreen: Point, nextZoom: number): Camera {
  const zoom = clampZoom(nextZoom);
  const anchorCanvas = screenToCanvas(camera, anchorScreen);
  return {
    zoom,
    x: anchorCanvas.x - anchorScreen.x / zoom,
    y: anchorCanvas.y - anchorScreen.y / zoom,
  };
}

/** The canvas-space rectangle currently visible in a viewport of the given size. */
export function visibleCanvasRect(camera: Camera, viewport: Size): Rect {
  return {
    x: camera.x,
    y: camera.y,
    width: viewport.width / camera.zoom,
    height: viewport.height / camera.zoom,
  };
}

/** A camera that fits `rect` inside the viewport with `padding` screen pixels on each side. */
export function fitRect(rect: Rect, viewport: Size, padding = 48): Camera {
  const availableWidth = Math.max(1, viewport.width - padding * 2);
  const availableHeight = Math.max(1, viewport.height - padding * 2);
  const zoom = clampZoom(
    Math.min(availableWidth / Math.max(1, rect.width), availableHeight / Math.max(1, rect.height)),
  );
  return {
    zoom,
    x: rect.x + rect.width / 2 - viewport.width / 2 / zoom,
    y: rect.y + rect.height / 2 - viewport.height / 2 / zoom,
  };
}
