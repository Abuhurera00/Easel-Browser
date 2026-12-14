import { app, shell, type BrowserWindow } from 'electron';
import { autoUpdater } from 'electron-updater';
import { IpcChannel, type UpdateStatus } from '../shared/ipc';

export const RELEASES_URL = 'https://github.com/Abuhurera00/Easel-Browser/releases/latest';

const FIRST_CHECK_DELAY_MS = 15_000;
const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

/**
 * How updates work on this build:
 * - install: download in the background, then offer "Restart to update" (Windows NSIS, AppImage)
 * - notify: only say a new version exists (macOS, where installing needs a signed app)
 * - off: development, tests, or a format that cannot update itself
 */
export type UpdateMode = 'install' | 'notify' | 'off';

export function updateMode(
  platform: string,
  env: Readonly<Record<string, string | undefined>>,
  isPackaged: boolean,
): UpdateMode {
  if (!isPackaged || env.EASEL_DISABLE_UPDATES || env.EASEL_SMOKE_TEST) return 'off';
  if (platform === 'win32') return 'install';
  if (platform === 'linux') return env.APPIMAGE ? 'install' : 'off';
  if (platform === 'darwin') return 'notify';
  return 'off';
}

/** Checks GitHub Releases for a newer version and tells the shell UI about it. */
export class Updates {
  private status: UpdateStatus = { state: 'idle' };
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly window: BrowserWindow,
    readonly mode: UpdateMode = updateMode(process.platform, process.env, app.isPackaged),
  ) {}

  start(): void {
    if (this.mode === 'off') return;
    autoUpdater.autoDownload = this.mode === 'install';
    autoUpdater.autoInstallOnAppQuit = this.mode === 'install';
    autoUpdater.allowPrerelease = false;
    // Quiet by default; failures (offline, rate limits) just mean "try again later".
    autoUpdater.logger = null;

    autoUpdater.on('update-available', (info) => {
      this.set(
        this.mode === 'install'
          ? { state: 'downloading', version: info.version, percent: 0 }
          : { state: 'available', version: info.version },
      );
    });
    autoUpdater.on('download-progress', (progress) => {
      if (this.status.state === 'downloading') {
        this.set({ ...this.status, percent: Math.round(progress.percent) });
      }
    });
    autoUpdater.on('update-downloaded', (info) =>
      this.set({ state: 'ready', version: info.version }),
    );
    autoUpdater.on('error', () => {
      if (this.status.state === 'downloading') this.set({ state: 'idle' });
    });

    const check = () => void autoUpdater.checkForUpdates().catch(() => undefined);
    this.timer = setTimeout(() => {
      check();
      this.timer = setInterval(check, CHECK_INTERVAL_MS);
    }, FIRST_CHECK_DELAY_MS);
  }

  current(): UpdateStatus {
    return this.status;
  }

  /** "Restart to update" (install mode) or "Download" (notify mode). */
  act(): void {
    if (this.status.state === 'ready') {
      autoUpdater.quitAndInstall();
    } else if (this.status.state === 'available') {
      void shell.openExternal(RELEASES_URL);
    }
  }

  dispose(): void {
    clearTimeout(this.timer);
    clearInterval(this.timer);
  }

  private set(status: UpdateStatus): void {
    this.status = status;
    if (!this.window.isDestroyed()) this.window.webContents.send(IpcChannel.updateStatus, status);
  }
}
