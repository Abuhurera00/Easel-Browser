import { canvasToScreen, type Camera, type Rect, type Tile } from '@easel/canvas-core';
import type { PermissionKind, PermissionRequest } from '../../shared/ipc';

const WHAT: Record<PermissionKind, string> = {
  camera: 'use your camera',
  microphone: 'use your microphone',
  'camera-microphone': 'use your camera and microphone',
  notifications: 'show notifications',
  location: 'know your location',
};

export const PROMPT_WIDTH = 420;
export const PROMPT_HEIGHT = 44;
const PROMPT_GAP = 8;
/** Prompts stay below the window's top strip (spaces, window buttons) and right of the tabs. */
const PROMPT_MIN_X = 64;
const PROMPT_MIN_Y = 56;

/** Where each prompt is drawn: just above the tile that asked, stacked upwards. */
function promptPosition(camera: Camera, tile: Tile, index: number): Rect {
  const origin = canvasToScreen(camera, tile);
  const stacked = (PROMPT_HEIGHT + PROMPT_GAP) * index;
  return {
    x: Math.max(PROMPT_MIN_X, origin.x),
    y: Math.max(PROMPT_MIN_Y + stacked, origin.y - 40 - (PROMPT_HEIGHT + PROMPT_GAP) * (index + 1)),
    width: PROMPT_WIDTH,
    height: PROMPT_HEIGHT,
  };
}

/**
 * Screen areas covered by open prompts. Pages under them are shown as snapshots while the
 * prompt is open, because live pages are drawn above the shell UI and would hide it.
 */
export function promptRects(
  camera: Camera,
  tiles: readonly Tile[],
  requests: readonly PermissionRequest[],
): Rect[] {
  return requests.flatMap((request, index) => {
    const tile = tiles.find((candidate) => candidate.id === request.tileId);
    return tile ? [promptPosition(camera, tile, index)] : [];
  });
}

interface PermissionPromptsProps {
  camera: Camera;
  tiles: readonly Tile[];
  requests: readonly PermissionRequest[];
  onReply(requestId: string, allow: boolean): void;
}

/** "site wants to ..." prompts, shown just above the tile that asked. */
export function PermissionPrompts({ camera, tiles, requests, onReply }: PermissionPromptsProps) {
  return (
    <div className="overlay">
      {requests.map((request, index) => {
        const tile = tiles.find((candidate) => candidate.id === request.tileId);
        if (!tile) return null;
        const rect = promptPosition(camera, tile, index);
        const host = new URL(request.origin).host;
        return (
          <div
            key={request.requestId}
            className="permission-prompt"
            role="alertdialog"
            aria-label={`${host} wants to ${WHAT[request.permission]}`}
            data-permission-for={request.tileId}
            style={{
              transform: `translate(${rect.x}px, ${rect.y}px)`,
              width: rect.width,
              height: rect.height,
            }}
          >
            <span className="permission-prompt__text">
              <strong>{host}</strong> wants to {WHAT[request.permission]}
            </span>
            <button type="button" onClick={() => onReply(request.requestId, false)}>
              Block
            </button>
            <button
              type="button"
              className="permission-prompt__allow"
              onClick={() => onReply(request.requestId, true)}
            >
              Allow
            </button>
          </div>
        );
      })}
    </div>
  );
}
