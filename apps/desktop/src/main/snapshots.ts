import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { protocol } from 'electron';
import { isSafeTileId, SNAPSHOT_SCHEME, snapshotUrl } from '../shared/board';

/** Must run before the app is ready. */
export function registerSnapshotScheme(): void {
  protocol.registerSchemesAsPrivileged([
    { scheme: SNAPSHOT_SCHEME, privileges: { standard: true, secure: true } },
  ]);
}

/**
 * Snapshot images on disk, one JPEG per tile, served to the shell UI through a private scheme.
 * Only the default session (the shell) gets the handler; tile pages run in their own session
 * and cannot read snapshots.
 */
export class SnapshotFiles {
  private readonly versions = new Map<string, number>();

  constructor(private readonly dir: string) {
    mkdirSync(dir, { recursive: true });
  }

  private file(id: string): string {
    return join(this.dir, `${id}.jpg`);
  }

  /** Serve easel-snapshot://tile/<id>. Call once the app is ready. */
  serve(): void {
    protocol.handle(SNAPSHOT_SCHEME, async (request) => {
      const url = new URL(request.url);
      const id = url.pathname.replace(/^\//, '');
      if (url.hostname !== 'tile' || !isSafeTileId(id)) {
        return new Response('bad request', { status: 400 });
      }
      try {
        const body = await readFile(this.file(id));
        return new Response(body, {
          headers: { 'content-type': 'image/jpeg', 'cache-control': 'no-store' },
        });
      } catch {
        return new Response('not found', { status: 404 });
      }
    });
  }

  /** Write a snapshot and return the URL the UI should load it from. */
  write(id: string, jpeg: Buffer): string | undefined {
    if (!isSafeTileId(id)) return undefined;
    writeFileSync(this.file(id), jpeg);
    const version = Date.now();
    this.versions.set(id, version);
    return snapshotUrl(id, version);
  }

  remove(id: string): void {
    if (!isSafeTileId(id)) return;
    this.versions.delete(id);
    rmSync(this.file(id), { force: true });
  }

  /** URLs for every snapshot on disk, by tile id. */
  existing(): Record<string, string> {
    const result: Record<string, string> = {};
    for (const name of readdirSync(this.dir)) {
      const id = name.replace(/\.jpg$/, '');
      if (name.endsWith('.jpg') && isSafeTileId(id)) {
        result[id] = snapshotUrl(id, this.versions.get(id) ?? 0);
      }
    }
    return result;
  }
}
