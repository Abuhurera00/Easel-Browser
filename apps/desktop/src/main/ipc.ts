import { ipcMain, type BrowserWindow, type IpcMainEvent } from 'electron';
import { IpcChannel } from '../shared/ipc';
import { isAllowedTileUrl } from '../shared/url';
import { isTileId, isTileLayoutList, isViewBounds } from '../shared/validate';
import { isStoredBoard } from '../shared/board-validate';
import type { LoadedBoard } from '../shared/board';
import type { DownloadManager } from './downloads';
import type { PermissionBroker } from './permissions';
import type { SnapshotFiles } from './snapshots';
import type { Store } from './store';
import type { TileManager } from './tiles';
import type { Updates } from './updates';

export interface Services {
  tiles: TileManager;
  store: Store;
  snapshots: SnapshotFiles;
  permissions: PermissionBroker;
  downloads: DownloadManager;
  updates: Updates;
}

const isShortString = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length <= max;

/** Registers IPC handlers. Only the given window's own UI may call them. */
export function registerIpc(window: BrowserWindow, services: Services): () => void {
  const { tiles, store, snapshots, permissions, downloads, updates } = services;
  const fromShell = (event: IpcMainEvent) =>
    !window.isDestroyed() &&
    event.sender === window.webContents &&
    event.senderFrame?.parent === null;

  const handlers: Record<string, (event: IpcMainEvent, ...args: unknown[]) => void> = {
    [IpcChannel.tileCreate]: (event, id, url) => {
      if (fromShell(event) && isTileId(id) && typeof url === 'string' && isAllowedTileUrl(url)) {
        tiles.create(id, url);
      }
    },
    [IpcChannel.tileDestroy]: (event, id) => {
      if (fromShell(event) && isTileId(id)) tiles.destroy(id);
    },
    [IpcChannel.tileNavigate]: (event, id, url) => {
      if (fromShell(event) && isTileId(id) && typeof url === 'string' && isAllowedTileUrl(url)) {
        tiles.navigate(id, url);
      }
    },
    [IpcChannel.tileBack]: (event, id) => {
      if (fromShell(event) && isTileId(id)) tiles.goBack(id);
    },
    [IpcChannel.tileForward]: (event, id) => {
      if (fromShell(event) && isTileId(id)) tiles.goForward(id);
    },
    [IpcChannel.tileReload]: (event, id) => {
      if (fromShell(event) && isTileId(id)) tiles.reload(id);
    },
    [IpcChannel.tilesLayout]: (event, layouts) => {
      if (fromShell(event) && isTileLayoutList(layouts)) tiles.layout(layouts);
    },
    [IpcChannel.tilesArea]: (event, area) => {
      if (fromShell(event) && isViewBounds(area)) tiles.setArea(area);
    },
    [IpcChannel.tileFind]: (event, id, text, options) => {
      const opts = options as { forward?: unknown; findNext?: unknown } | null;
      if (
        fromShell(event) &&
        isTileId(id) &&
        isShortString(text, 1000) &&
        typeof opts?.forward === 'boolean' &&
        typeof opts.findNext === 'boolean'
      ) {
        tiles.find(id, text, { forward: opts.forward, findNext: opts.findNext });
      }
    },
    [IpcChannel.tileStopFind]: (event, id) => {
      if (fromShell(event) && isTileId(id)) tiles.stopFind(id);
    },
    [IpcChannel.tileDevtools]: (event, id) => {
      if (fromShell(event) && isTileId(id)) tiles.toggleDevtools(id);
    },
    [IpcChannel.tileFocusPage]: (event, id) => {
      if (fromShell(event) && isTileId(id)) tiles.focusPage(id);
    },
    [IpcChannel.permissionReply]: (event, requestId, allow) => {
      if (fromShell(event) && isShortString(requestId, 64) && typeof allow === 'boolean') {
        permissions.reply(requestId, allow);
      }
    },
    [IpcChannel.downloadCancel]: (event, id) => {
      if (fromShell(event) && isShortString(id, 64)) downloads.cancel(id);
    },
    [IpcChannel.downloadShow]: (event, id) => {
      if (fromShell(event) && isShortString(id, 64)) downloads.showInFolder(id);
    },
    [IpcChannel.downloadClear]: (event) => {
      if (fromShell(event)) downloads.clearFinished();
    },
    [IpcChannel.updateAct]: (event) => {
      if (fromShell(event)) updates.act();
    },
  };

  const saveBoard = (board: unknown): boolean => {
    if (!isStoredBoard(board)) return false;
    for (const id of store.saveBoard(board)) snapshots.remove(id);
    return true;
  };
  handlers[IpcChannel.boardSave] = (event, board) => {
    if (fromShell(event)) saveBoard(board);
  };
  handlers[IpcChannel.boardSaveSync] = (event, board) => {
    event.returnValue = fromShell(event) && saveBoard(board);
  };

  for (const [channel, handler] of Object.entries(handlers)) ipcMain.on(channel, handler);
  const invokedByShell = (event: Electron.IpcMainInvokeEvent) =>
    !window.isDestroyed() &&
    event.sender === window.webContents &&
    event.senderFrame?.parent === null;
  ipcMain.handle(IpcChannel.updateGet, (event) =>
    invokedByShell(event) ? updates.current() : { state: 'idle' },
  );
  ipcMain.handle(IpcChannel.downloadList, (event) =>
    invokedByShell(event) ? downloads.list() : [],
  );
  ipcMain.handle(IpcChannel.historySearch, (event, query) =>
    invokedByShell(event) && isShortString(query, 500) ? store.searchHistory(query, 30) : [],
  );
  ipcMain.handle(IpcChannel.boardLoad, (event): LoadedBoard | null => {
    if (!invokedByShell(event)) return null;
    const board = store.loadBoard();
    const files = snapshots.existing();
    const ids = new Set(board.tiles.map((tile) => tile.id));
    const known = Object.fromEntries(Object.entries(files).filter(([id]) => ids.has(id)));
    // Snapshots left over from tiles that no longer exist.
    for (const id of Object.keys(files)) if (!ids.has(id)) snapshots.remove(id);
    return { ...board, snapshots: known };
  });
  return () => {
    for (const [channel, handler] of Object.entries(handlers)) {
      ipcMain.removeListener(channel, handler);
    }
    ipcMain.removeHandler(IpcChannel.boardLoad);
    ipcMain.removeHandler(IpcChannel.downloadList);
    ipcMain.removeHandler(IpcChannel.updateGet);
    ipcMain.removeHandler(IpcChannel.historySearch);
  };
}
