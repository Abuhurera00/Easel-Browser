import { Icon } from './Icons';

interface ToolbarProps {
  zoom: number;
  tileCount: number;
  canZoomIn: boolean;
  canZoomOut: boolean;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onZoomToFit: () => void;
}

/** Board controls, floating at the bottom left: zoom out, zoom level (reset), zoom in, fit. */
export function Toolbar(props: ToolbarProps) {
  return (
    <div className="island island--row toolbar" role="toolbar" aria-label="Canvas">
      <button
        type="button"
        className="icon-button"
        onClick={props.onZoomOut}
        disabled={!props.canZoomOut}
        title="Zoom out (Ctrl −)"
        aria-label="Zoom out"
      >
        <Icon name="minus" />
      </button>
      <button
        type="button"
        className="toolbar__zoom"
        onClick={props.onResetZoom}
        title="Actual size (Ctrl 0)"
      >
        {Math.round(props.zoom * 100)}%
      </button>
      <button
        type="button"
        className="icon-button"
        onClick={props.onZoomIn}
        disabled={!props.canZoomIn}
        title="Zoom in (Ctrl +)"
        aria-label="Zoom in"
      >
        <Icon name="plus" />
      </button>
      <span className="island__divider" aria-hidden />
      <button
        type="button"
        className="icon-button"
        onClick={props.onZoomToFit}
        disabled={props.tileCount === 0}
        title="Zoom to fit (Shift 1)"
        aria-label="Zoom to fit"
      >
        <Icon name="fit" />
      </button>
    </div>
  );
}
