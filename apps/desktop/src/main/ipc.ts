import { ipcMain, type BrowserWindow, type IpcMainEvent } from 'electron';
import { IpcChannel } from '../shared/ipc';
import { isAllowedTileUrl } from '../shared/url';
import { isTileId, isTileLayoutList } from '../shared/validate';
import { isStoredBoard } from '../shared/board-validate';
import type { LoadedBoard } from '../shared/board';
import type { SnapshotFiles } from './snapshots';
import type { Store } from './store';
import type { TileManager } from './tiles';

/** Registers IPC handlers. Only the given window's own UI may call them. */
export function registerIpc(
  window: BrowserWindow,
  tiles: TileManager,
  store: Store,
  snapshots: SnapshotFiles,
): () => void {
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
  ipcMain.handle(IpcChannel.boardLoad, (event): LoadedBoard | null => {
    if (event.sender !== window.webContents || event.senderFrame?.parent !== null) return null;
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
  };
}
