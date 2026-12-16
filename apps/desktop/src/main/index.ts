import { join } from 'node:path';
import { app, BrowserWindow, Menu, nativeTheme, screen, shell, type Rectangle } from 'electron';
import { DEFAULT_CONFIG } from '../shared/ipc';
import { registerIpc } from './ipc';
import { DownloadManager, parseSavedDownloads } from './downloads';
import { PermissionBroker, type PermissionDecisions } from './permissions';
import { registerSnapshotScheme, SnapshotFiles } from './snapshots';
import { Store } from './store';
import { TileManager, tileSession } from './tiles';
import { paintWindowChrome, Spaces, titleBarOverlay } from './spaces';
import { Updates } from './updates';

const isSmokeTest = process.env.EASEL_SMOKE_TEST === '1';

// Tests shorten hibernation so they do not have to wait minutes.
const hibernateAfterMs = Number(process.env.EASEL_HIBERNATE_MS) || DEFAULT_CONFIG.hibernateAfterMs;

// Tests run with a throwaway profile so they never touch (or lock) the real one.
const userDataOverride = process.env.EASEL_USER_DATA_DIR;
if (userDataOverride) app.setPath('userData', userDataOverride);

registerSnapshotScheme();

interface SavedWindow extends Rectangle {
  maximized: boolean;
}

const WINDOW_SETTING = 'window';
const PERMISSIONS_SETTING = 'permissions';
const DOWNLOADS_SETTING = 'downloads';

/** Saved window bounds, if they still fit on a connected display. */
function savedWindow(store: Store): SavedWindow | undefined {
  const saved = store.getSetting<SavedWindow>(WINDOW_SETTING);
  if (!saved || ![saved.x, saved.y, saved.width, saved.height].every(Number.isFinite)) {
    return undefined;
  }
  const visible = screen.getAllDisplays().some(({ workArea }) => {
    const overlapX =
      Math.min(workArea.x + workArea.width, saved.x + saved.width) - Math.max(workArea.x, saved.x);
    const overlapY =
      Math.min(workArea.y + workArea.height, saved.y + saved.height) -
      Math.max(workArea.y, saved.y);
    return overlapX >= 100 && overlapY >= 100;
  });
  return visible ? saved : undefined;
}

function createMainWindow(store: Store, snapshots: SnapshotFiles): BrowserWindow {
  const saved = savedWindow(store);
  const spaces = new Spaces(store, snapshots);
  spaces.applyTheme(null);
  const window = new BrowserWindow({
    ...(saved
      ? { x: saved.x, y: saved.y, width: saved.width, height: saved.height }
      : { width: 1280, height: 800 }),
    minWidth: 640,
    minHeight: 400,
    title: 'Easel',
    backgroundColor: spaces.background(),
    show: false,
    // The shell draws its own title bar (spaces, search, zoom); the system draws only the window
    // buttons: over the bar's right end on Windows and Linux, inset on macOS.
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    ...(process.platform === 'darwin'
      ? { trafficLightPosition: { x: 14, y: 13 } }
      : { titleBarOverlay: titleBarOverlay() }),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      additionalArguments: [
        `--easel-version=${app.getVersion()}`,
        `--easel-hibernate-ms=${hibernateAfterMs}`,
      ],
    },
  });

  // The system theme can change while the app runs ("System" setting).
  const repaint = () => paintWindowChrome(window);
  nativeTheme.on('updated', repaint);
  window.once('closed', () => nativeTheme.off('updated', repaint));

  window.once('ready-to-show', () => {
    if (saved?.maximized) window.maximize();
    if (!isSmokeTest) window.show();
  });

  // The shell UI never navigates. Links that try to open a window go to the system browser for now.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event) => event.preventDefault());

  const tiles = new TileManager(window, {
    saveSnapshot: (id, jpeg) => snapshots.write(id, jpeg),
    getScroll: (id) => store.getScroll(id),
    setScroll: (id, scroll) => store.setScroll(id, scroll),
    addVisit: (url, title) => store.addVisit(url, title),
    setVisitTitle: (url, title) => store.setVisitTitle(url, title),
    getHistory: (id) => store.getTileHistory(id),
    setHistory: (id, history) => store.setTileHistory(id, history),
  });
  const permissions = new PermissionBroker(
    window,
    (contents) => tiles.idOf(contents),
    store.getSetting<PermissionDecisions>(PERMISSIONS_SETTING) ?? {},
    (decisions) => store.setSetting(PERMISSIONS_SETTING, decisions),
  );
  permissions.attach(tileSession());
  // Tests send downloads to a throwaway folder.
  const downloads = new DownloadManager(
    window,
    process.env.EASEL_DOWNLOADS_DIR || app.getPath('downloads'),
    parseSavedDownloads(store.getSetting(DOWNLOADS_SETTING)),
    (saved) => store.setSetting(DOWNLOADS_SETTING, saved),
  );
  downloads.attach(tileSession());
  const updates = new Updates(window);
  const unregisterIpc = registerIpc(window, {
    tiles,
    store,
    snapshots,
    permissions,
    downloads,
    updates,
    spaces,
  });
  updates.start();
  // If the shell UI reloads, its tiles are gone; drop the orphaned page views.
  window.webContents.on('did-start-loading', () => tiles.destroyAll());
  window.on('close', () => {
    store.setSetting(WINDOW_SETTING, {
      ...window.getNormalBounds(),
      maximized: window.isMaximized(),
    });
    permissions.denyAll();
    downloads.save();
    updates.dispose();
    tiles.dispose();
  });
  window.on('closed', () => unregisterIpc());

  if (isSmokeTest) {
    window.webContents.once('did-finish-load', async () => {
      // Give React a moment, then confirm the UI rendered and the preload bridge is present.
      await new Promise((resolve) => setTimeout(resolve, 500));
      const ok = await window.webContents.executeJavaScript(
        "Boolean(window.easel && document.querySelector('.canvas'))",
      );
      if (ok) {
        console.log('EASEL_SMOKE_OK');
        app.quit();
      } else {
        console.error('EASEL_SMOKE_FAIL renderer did not render');
        app.exit(1);
      }
    });
    window.webContents.once('did-fail-load', (_event, code, description) => {
      console.error(`EASEL_SMOKE_FAIL ${code} ${description}`);
      app.exit(1);
    });
  }

  const devServerUrl = process.env.ELECTRON_RENDERER_URL;
  if (!app.isPackaged && devServerUrl) {
    void window.loadURL(devServerUrl);
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'));
  }

  return window;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const [window] = BrowserWindow.getAllWindows();
    if (window) {
      if (window.isMinimized()) window.restore();
      window.focus();
    }
  });

  void app.whenReady().then(() => {
    // No default menu: its shortcuts (reload, page zoom) would act on the shell or a tile directly.
    Menu.setApplicationMenu(null);
    const store = new Store(join(app.getPath('userData'), 'easel.db'));
    const snapshots = new SnapshotFiles(join(app.getPath('userData'), 'snapshots'));
    snapshots.serve();
    app.on('will-quit', () => store.close());

    createMainWindow(store, snapshots);
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow(store, snapshots);
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
