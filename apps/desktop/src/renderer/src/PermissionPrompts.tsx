import { canvasToScreen, type Camera, type Tile } from '@easel/canvas-core';
import type { PermissionKind, PermissionRequest } from '../../shared/ipc';

const WHAT: Record<PermissionKind, string> = {
  camera: 'use your camera',
  microphone: 'use your microphone',
  'camera-microphone': 'use your camera and microphone',
  notifications: 'show notifications',
  location: 'know your location',
};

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
        const origin = canvasToScreen(camera, tile);
        const host = new URL(request.origin).host;
        return (
          <div
            key={request.requestId}
            className="permission-prompt"
            role="alertdialog"
            aria-label={`${host} wants to ${WHAT[request.permission]}`}
            data-permission-for={request.tileId}
            style={{
              transform: `translate(${Math.max(8, origin.x)}px, ${Math.max(8, origin.y - 84 - index * 52)}px)`,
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
