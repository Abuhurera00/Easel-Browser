interface ToolbarProps {
  zoom: number;
  tileCount: number;
  canZoomIn: boolean;
  canZoomOut: boolean;
  onAddTile: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onZoomToFit: () => void;
}

export function Toolbar(props: ToolbarProps) {
  return (
    <div className="toolbar" role="toolbar" aria-label="Canvas">
      <button type="button" onClick={props.onAddTile} title="New tile (N)">
        + Tile
      </button>
      <span className="toolbar__divider" />
      <button
        type="button"
        onClick={props.onZoomOut}
        disabled={!props.canZoomOut}
        title="Zoom out (Ctrl -)"
        aria-label="Zoom out"
      >
        −
      </button>
      <button
        type="button"
        className="toolbar__zoom"
        onClick={props.onResetZoom}
        title="Reset zoom (Ctrl 0)"
      >
        {Math.round(props.zoom * 100)}%
      </button>
      <button
        type="button"
        onClick={props.onZoomIn}
        disabled={!props.canZoomIn}
        title="Zoom in (Ctrl +)"
        aria-label="Zoom in"
      >
        +
      </button>
      <button
        type="button"
        onClick={props.onZoomToFit}
        disabled={props.tileCount === 0}
        title="Zoom to fit (Shift 1)"
      >
        Fit
      </button>
    </div>
  );
}
