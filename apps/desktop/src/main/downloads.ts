import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { shell, type BrowserWindow, type DownloadItem, type Session } from 'electron';
import { IpcChannel, type DownloadItemInfo } from '../shared/ipc';

/** Make a downloaded file name safe for every OS. */
export function safeFilename(name: string): string {
  const cleaned = basename(name.replace(/\\/g, '/'))
    // Reserved characters on Windows, control characters everywhere.
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 200);
  const reserved = /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i;
  if (!cleaned || reserved.test(cleaned)) return `download${cleaned ? `-${cleaned}` : ''}`;
  return cleaned;
}

/** `name.ext`, then `name (1).ext`, `name (2).ext`, ... until the path is free. */
export function uniquePath(dir: string, name: string, exists: (path: string) => boolean): string {
  const ext = extname(name);
  const stem = name.slice(0, name.length - ext.length);
  let candidate = join(dir, name);
  for (let n = 1; exists(candidate); n += 1) candidate = join(dir, `${stem} (${n})${ext}`);
  return candidate;
}

/** Saves downloads straight into the Downloads folder and reports progress to the shell. */
export class DownloadManager {
  private readonly items = new Map<string, { item: DownloadItem; info: DownloadItemInfo }>();

  constructor(
    private readonly window: BrowserWindow,
    private readonly downloadsDir: string,
  ) {}

  attach(session: Session): void {
    session.on('will-download', (_event, item) => {
      const id = randomUUID();
      const filename = safeFilename(item.getFilename());
      const path = uniquePath(this.downloadsDir, filename, existsSync);
      item.setSavePath(path);
      const info: DownloadItemInfo = {
        id,
        filename: basename(path),
        url: item.getURL(),
        receivedBytes: 0,
        totalBytes: item.getTotalBytes(),
        state: 'progressing',
        startedAt: Date.now(),
      };
      this.items.set(id, { item, info });
      const update = (state?: DownloadItemInfo['state']) => {
        info.receivedBytes = item.getReceivedBytes();
        info.totalBytes = item.getTotalBytes();
        if (state) info.state = state;
        this.send(info);
      };
      item.on('updated', (_e, state) =>
        update(state === 'interrupted' ? 'interrupted' : undefined),
      );
      item.once('done', (_e, state) => update(state));
      update();
    });
  }

  list(): DownloadItemInfo[] {
    return [...this.items.values()].map(({ info }) => ({ ...info }));
  }

  cancel(id: string): void {
    const entry = this.items.get(id);
    if (entry?.info.state === 'progressing') entry.item.cancel();
  }

  showInFolder(id: string): void {
    const entry = this.items.get(id);
    if (entry?.info.state === 'completed') shell.showItemInFolder(entry.item.getSavePath());
  }

  private send(info: DownloadItemInfo): void {
    if (!this.window.isDestroyed()) {
      this.window.webContents.send(IpcChannel.downloadUpdate, { ...info });
    }
  }
}
