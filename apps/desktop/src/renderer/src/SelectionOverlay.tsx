import { canvasRectToScreen, RESIZE_HANDLES, type Camera, type Rect } from '@easel/canvas-core';

interface SelectionOverlayProps {
  camera: Camera;
  /** Bounds of each selected tile, in canvas units. */
  selected: readonly Rect[];
  /** Show resize handles (only when exactly one tile is selected). */
  showHandles: boolean;
  /** Box-selection rectangle in canvas units, while dragging one. */
  marquee: Rect | null;
}

/** Selection outlines, handles and the marquee, drawn in screen pixels so they keep a constant size. */
export function SelectionOverlay({
  camera,
  selected,
  showHandles,
  marquee,
}: SelectionOverlayProps) {
  return (
    <div className="overlay">
      {selected.map((rect, index) => {
        const screen = canvasRectToScreen(camera, rect);
        return (
          <div
            key={index}
            className="selection"
            style={{
              transform: `translate(${screen.x}px, ${screen.y}px)`,
              width: screen.width,
              height: screen.height,
            }}
          >
            {showHandles &&
              RESIZE_HANDLES.map((handle) => (
                <span key={handle} className={`handle handle--${handle}`} />
              ))}
          </div>
        );
      })}
      {marquee && <MarqueeBox camera={camera} rect={marquee} />}
    </div>
  );
}

function MarqueeBox({ camera, rect }: { camera: Camera; rect: Rect }) {
  const screen = canvasRectToScreen(camera, rect);
  return (
    <div
      className="marquee"
      style={{
        transform: `translate(${screen.x}px, ${screen.y}px)`,
        width: screen.width,
        height: screen.height,
      }}
    />
  );
}
