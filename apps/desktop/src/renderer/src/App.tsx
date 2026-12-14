import { useRef, useState, type PointerEvent, type WheelEvent } from 'react';
import { DEFAULT_CAMERA, panBy, zoomAt, type Camera } from '@easel/canvas-core';

const GRID_SIZE = 32;

export function App() {
  const [camera, setCamera] = useState<Camera>(DEFAULT_CAMERA);
  const dragStart = useRef<{ x: number; y: number } | null>(null);

  function handleWheel(event: WheelEvent<HTMLDivElement>) {
    const anchor = { x: event.clientX, y: event.clientY };
    if (event.ctrlKey || event.metaKey) {
      const factor = Math.exp(-event.deltaY * 0.0015);
      setCamera((current) => zoomAt(current, anchor, current.zoom * factor));
    } else {
      setCamera((current) => panBy(current, { x: -event.deltaX, y: -event.deltaY }));
    }
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 && event.button !== 1) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStart.current = { x: event.clientX, y: event.clientY };
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const start = dragStart.current;
    if (!start) return;
    const delta = { x: event.clientX - start.x, y: event.clientY - start.y };
    dragStart.current = { x: event.clientX, y: event.clientY };
    setCamera((current) => panBy(current, delta));
  }

  function handlePointerUp() {
    dragStart.current = null;
  }

  const gridStep = GRID_SIZE * camera.zoom;
  const { versions } = window.easel;

  return (
    <div
      className="canvas"
      style={{
        backgroundSize: `${gridStep}px ${gridStep}px`,
        backgroundPosition: `${-camera.x * camera.zoom}px ${-camera.y * camera.zoom}px`,
      }}
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
    >
      <div className="welcome">
        <h1>Easel</h1>
        <p>Your pages, spread out.</p>
        <p className="hint">Drag to pan. Ctrl + scroll to zoom.</p>
      </div>
      <footer className="status">
        v{versions.app} · zoom {Math.round(camera.zoom * 100)}% · Electron {versions.electron} ·
        Chromium {versions.chrome}
      </footer>
    </div>
  );
}
