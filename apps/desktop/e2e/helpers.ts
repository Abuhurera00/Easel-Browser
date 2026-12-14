import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test';

export const appDir = resolve(__dirname, '..');

export async function launchApp(
  env: Record<string, string> = {},
): Promise<{ app: ElectronApplication; page: Page }> {
  // E2E_EXECUTABLE runs the suite against a packaged build instead of the dev output.
  const executablePath = process.env.E2E_EXECUTABLE;
  const sandboxArgs = process.platform === 'linux' ? ['--no-sandbox'] : [];
  const app = await electron.launch({
    ...(executablePath ? { executablePath, args: sandboxArgs } : { args: ['.', ...sandboxArgs] }),
    cwd: appDir,
    env: {
      ...process.env,
      EASEL_USER_DATA_DIR: mkdtempSync(join(tmpdir(), 'easel-e2e-')),
      EASEL_DISABLE_UPDATES: '1',
      ...env,
    },
  });
  const page = await app.firstWindow();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.locator('.canvas[data-ready]').waitFor();
  return { app, page };
}

export interface NativeView {
  bounds: { x: number; y: number; width: number; height: number };
  visible: boolean;
  zoomFactor: number;
  url: string;
}

/** The live page views attached to the main window, bottom to top. */
export function nativeViews(app: ElectronApplication): Promise<NativeView[]> {
  return app.evaluate(({ BrowserWindow }) => {
    const [window] = BrowserWindow.getAllWindows();
    if (!window) return [];
    const layer = window.contentView.children[0];
    // Page bounds are relative to the clipping layer; report them in window coordinates.
    const offset = layer?.getBounds() ?? { x: 0, y: 0 };
    return (layer?.children ?? []).map((view) => {
      const contents = (view as Electron.WebContentsView).webContents;
      const bounds = view.getBounds();
      return {
        bounds: { ...bounds, x: bounds.x + offset.x, y: bounds.y + offset.y },
        visible: view.getVisible(),
        zoomFactor: contents.getZoomFactor(),
        url: contents.getURL(),
      };
    });
  });
}

/** Run a script inside the live page whose URL contains `urlPart`, as if the user did it. */
export function runInPage(app: ElectronApplication, urlPart: string, script: string) {
  return app.evaluate(
    ({ BrowserWindow }, { urlPart, script }) => {
      const [window] = BrowserWindow.getAllWindows();
      const view = (window?.contentView.children[0]?.children ?? []).find((child) =>
        (child as Electron.WebContentsView).webContents.getURL().includes(urlPart),
      ) as Electron.WebContentsView | undefined;
      if (!view) throw new Error(`no page matching ${urlPart}`);
      return view.webContents.executeJavaScript(script, true);
    },
    { urlPart, script },
  );
}

/** The app's shortcut modifier: Cmd on macOS, Ctrl elsewhere. */
export const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
