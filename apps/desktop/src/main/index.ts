import { join } from 'node:path';
import { app, BrowserWindow, Menu, shell } from 'electron';
import { registerIpc } from './ipc';
import { TileManager } from './tiles';
import { DEFAULT_CONFIG } from '../shared/ipc';

const isSmokeTest = process.env.EASEL_SMOKE_TEST === '1';

// Tests run with a throwaway profile so they never touch (or lock) the real one.
// Tests shorten hibernation so they do not have to wait minutes.
const hibernateAfterMs = Number(process.env.EASEL_HIBERNATE_MS) || DEFAULT_CONFIG.hibernateAfterMs;

const userDataOverride = process.env.EASEL_USER_DATA_DIR;
if (userDataOverride) app.setPath('userData', userDataOverride);

function createMainWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 640,
    minHeight: 400,
    title: 'Easel',
    backgroundColor: '#f4f1ea',
    show: false,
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

  window.once('ready-to-show', () => {
    if (!isSmokeTest) window.show();
  });

  // The shell UI never navigates. Links that try to open a window go to the system browser for now.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event) => event.preventDefault());

  const tiles = new TileManager(window);
  const unregisterIpc = registerIpc(window, tiles);
  // If the shell UI reloads, its tiles are gone; drop the orphaned page views.
  window.webContents.on('did-start-loading', () => tiles.destroyAll());
  window.on('close', () => tiles.dispose());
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
    createMainWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
