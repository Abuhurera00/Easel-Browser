import { ipcMain, type BrowserWindow, type IpcMainEvent } from 'electron';
import { IpcChannel } from '../shared/ipc';
import { isAllowedTileUrl } from '../shared/url';
import { isTileId, isTileLayoutList } from '../shared/validate';
import type { TileManager } from './tiles';

/** Registers IPC handlers. Only the given window's own UI may call them. */
export function registerIpc(window: BrowserWindow, tiles: TileManager): () => void {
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

  for (const [channel, handler] of Object.entries(handlers)) ipcMain.on(channel, handler);
  return () => {
    for (const [channel, handler] of Object.entries(handlers)) {
      ipcMain.removeListener(channel, handler);
    }
  };
}
