import { randomUUID } from 'node:crypto';
import type { BrowserWindow, Session, WebContents } from 'electron';
import { IpcChannel, type PermissionKind, type PermissionRequest } from '../shared/ipc';

/** Granted without asking: harmless, and expected by ordinary sites. */
const ALWAYS_ALLOWED = new Set(['clipboard-sanitized-write', 'fullscreen', 'window-management']);

type Decision = 'allow' | 'block';
export type PermissionDecisions = Record<string, Decision>;

interface PendingRequest {
  tileWebContentsId: number;
  key: string;
  callbacks: ((allowed: boolean) => void)[];
}

function originOf(url: string): string | null {
  try {
    const { protocol, origin } = new URL(url);
    return protocol === 'https:' || protocol === 'http:' ? origin : null;
  } catch {
    return null;
  }
}

/** Map an Electron permission request to the kind we ask the user about, or null to deny. */
export function permissionKind(
  permission: string,
  details: { mediaTypes?: readonly string[] } = {},
): PermissionKind | null {
  switch (permission) {
    case 'media': {
      const types = new Set(details.mediaTypes ?? []);
      if (types.has('video') && types.has('audio')) return 'camera-microphone';
      if (types.has('video')) return 'camera';
      if (types.has('audio')) return 'microphone';
      return null;
    }
    case 'notifications':
      return 'notifications';
    case 'geolocation':
      return 'location';
    default:
      return null;
  }
}

/**
 * Decides page permission requests. Known kinds are asked about in the shell UI, and the answer
 * is remembered per origin and kind. Anything else is denied.
 */
export class PermissionBroker {
  private readonly pending = new Map<string, PendingRequest>();

  constructor(
    private readonly window: BrowserWindow,
    /** Looks up which tile a page belongs to. */
    private readonly tileIdOf: (contents: WebContents) => string | undefined,
    private readonly decisions: PermissionDecisions,
    private readonly persist: (decisions: PermissionDecisions) => void,
  ) {}

  attach(session: Session): void {
    session.setPermissionRequestHandler((contents, permission, callback, details) => {
      if (ALWAYS_ALLOWED.has(permission)) return callback(true);
      const kind = permissionKind(permission, details as { mediaTypes?: string[] });
      const origin = originOf(details.requestingUrl ?? contents.getURL());
      const tileId = this.tileIdOf(contents);
      if (!kind || !origin || !tileId || this.window.isDestroyed()) return callback(false);

      const key = `${origin} ${kind}`;
      const decided = this.decisions[key];
      if (decided) return callback(decided === 'allow');

      // Share one prompt between identical requests that arrive while it is open.
      for (const [, request] of this.pending) {
        if (request.key === key && request.tileWebContentsId === contents.id) {
          request.callbacks.push(callback);
          return;
        }
      }
      const requestId = randomUUID();
      this.pending.set(requestId, { tileWebContentsId: contents.id, key, callbacks: [callback] });
      contents.once('destroyed', () => this.settle(requestId, false, false));
      const request: PermissionRequest = { requestId, tileId, origin, permission: kind };
      this.window.webContents.send(IpcChannel.permissionRequest, request);
    });

    session.setPermissionCheckHandler((_contents, permission, requestingOrigin, details) => {
      if (ALWAYS_ALLOWED.has(permission)) return true;
      const kind = permissionKind(
        permission,
        'mediaType' in details && details.mediaType ? { mediaTypes: [details.mediaType] } : {},
      );
      const origin = originOf(requestingOrigin);
      return Boolean(kind && origin && this.decisions[`${origin} ${kind}`] === 'allow');
    });
  }

  /** The user answered a prompt. */
  reply(requestId: string, allow: boolean): void {
    this.settle(requestId, allow, true);
  }

  private settle(requestId: string, allow: boolean, remember: boolean): void {
    const request = this.pending.get(requestId);
    if (!request) return;
    this.pending.delete(requestId);
    if (!remember && !this.window.isDestroyed()) {
      this.window.webContents.send(IpcChannel.permissionSettled, requestId);
    }
    if (remember) {
      this.decisions[request.key] = allow ? 'allow' : 'block';
      this.persist(this.decisions);
    }
    for (const callback of request.callbacks) callback(allow);
  }

  /** Deny everything still waiting (window closing). */
  denyAll(): void {
    for (const id of [...this.pending.keys()]) this.settle(id, false, false);
  }
}
