import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import {
  DEFAULT_CONFIG,
  IpcChannel,
  type EaselApi,
  type OpenTileRequest,
  type TilePageState,
  type TileSnapshot,
  type FindResult,
  type ShortcutEvent,
  type PermissionRequest,
  type DownloadItemInfo,
  type UpdateStatus,
  type Unsubscribe,
  type ZoomDirection,
} from '../shared/ipc';

function argValue(name: string): string | undefined {
  return process.argv.find((arg) => arg.startsWith(`--${name}=`))?.split('=')[1];
}

/** Subscribe to a main-process event without exposing ipcRenderer itself. */
function subscribe<T>(channel: string, listener: (payload: T) => void): Unsubscribe {
  const handler = (_event: IpcRendererEvent, payload: T) => listener(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

const api: EaselApi = {
  platform: process.platform,
  versions: {
    app: argValue('easel-version') ?? '0.0.0',
    electron: process.versions.electron ?? '',
    chrome: process.versions.chrome ?? '',
    node: process.versions.node,
  },
  config: {
    ...DEFAULT_CONFIG,
    hibernateAfterMs: Number(argValue('easel-hibernate-ms')) || DEFAULT_CONFIG.hibernateAfterMs,
  },
  tiles: {
    setArea: (area) => ipcRenderer.send(IpcChannel.tilesArea, area),
    create: (id, url, mobile) => ipcRenderer.send(IpcChannel.tileCreate, id, url, mobile),
    destroy: (id) => ipcRenderer.send(IpcChannel.tileDestroy, id),
    navigate: (id, url) => ipcRenderer.send(IpcChannel.tileNavigate, id, url),
    goBack: (id) => ipcRenderer.send(IpcChannel.tileBack, id),
    goForward: (id) => ipcRenderer.send(IpcChannel.tileForward, id),
    reload: (id) => ipcRenderer.send(IpcChannel.tileReload, id),
    layout: (layouts) => ipcRenderer.send(IpcChannel.tilesLayout, layouts),
    onState: (listener) => subscribe<TilePageState>(IpcChannel.tileState, listener),
    onOpenRequest: (listener) => subscribe<OpenTileRequest>(IpcChannel.tileOpenRequest, listener),
    onFocused: (listener) => subscribe<string>(IpcChannel.tileFocused, listener),
    onZoomRequest: (listener) => subscribe<ZoomDirection>(IpcChannel.canvasZoomRequest, listener),
    onSnapshot: (listener) => subscribe<TileSnapshot>(IpcChannel.tileSnapshot, listener),
    find: (id, text, options) => ipcRenderer.send(IpcChannel.tileFind, id, text, options),
    stopFind: (id) => ipcRenderer.send(IpcChannel.tileStopFind, id),
    onFindResult: (listener) => subscribe<FindResult>(IpcChannel.tileFindResult, listener),
    toggleDevtools: (id) => ipcRenderer.send(IpcChannel.tileDevtools, id),
    focusPage: (id) => ipcRenderer.send(IpcChannel.tileFocusPage, id),
    capture: (id) => ipcRenderer.invoke(IpcChannel.tileCapture, id),
    dragSource: (url) => ipcRenderer.invoke(IpcChannel.tileDragSource, url),
    onEscape: (listener) => subscribe<string>(IpcChannel.tileEscape, listener),
    onShortcut: (listener) => subscribe<ShortcutEvent>(IpcChannel.shortcut, listener),
  },
  permissions: {
    onRequest: (listener) => subscribe<PermissionRequest>(IpcChannel.permissionRequest, listener),
    onSettled: (listener) => subscribe<string>(IpcChannel.permissionSettled, listener),
    reply: (requestId, allow) => ipcRenderer.send(IpcChannel.permissionReply, requestId, allow),
  },
  downloads: {
    list: () => ipcRenderer.invoke(IpcChannel.downloadList),
    onUpdate: (listener) => subscribe<DownloadItemInfo>(IpcChannel.downloadUpdate, listener),
    cancel: (id) => ipcRenderer.send(IpcChannel.downloadCancel, id),
    showInFolder: (id) => ipcRenderer.send(IpcChannel.downloadShow, id),
    clearFinished: () => ipcRenderer.send(IpcChannel.downloadClear),
  },
  history: {
    search: (query) => ipcRenderer.invoke(IpcChannel.historySearch, query),
  },
  spaces: {
    list: () => ipcRenderer.invoke(IpcChannel.spacesList),
    create: () => ipcRenderer.invoke(IpcChannel.spacesCreate),
    rename: (id, name) => ipcRenderer.send(IpcChannel.spacesRename, id, name),
    recolor: (id, color) => ipcRenderer.send(IpcChannel.spacesRecolor, id, color),
    setIcon: (id, icon) => ipcRenderer.send(IpcChannel.spacesSetIcon, id, icon),
    remove: (id) => ipcRenderer.invoke(IpcChannel.spacesDelete, id),
    tileCount: (id) => ipcRenderer.invoke(IpcChannel.spacesTileCount, id),
    setActive: (id) => ipcRenderer.send(IpcChannel.spacesSetActive, id),
  },
  theme: {
    get: () => ipcRenderer.invoke(IpcChannel.themeGet),
    set: (theme) => ipcRenderer.send(IpcChannel.themeSet, theme),
  },
  updates: {
    current: () => ipcRenderer.invoke(IpcChannel.updateGet),
    onStatus: (listener) => subscribe<UpdateStatus>(IpcChannel.updateStatus, listener),
    act: () => ipcRenderer.send(IpcChannel.updateAct),
  },
  board: {
    load: (spaceId) => ipcRenderer.invoke(IpcChannel.boardLoad, spaceId),
    save: (board) => ipcRenderer.send(IpcChannel.boardSave, board),
    saveNow: (board) => {
      ipcRenderer.sendSync(IpcChannel.boardSaveSync, board);
    },
  },
};

contextBridge.exposeInMainWorld('easel', api);
