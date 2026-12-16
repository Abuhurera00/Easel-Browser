import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { launchApp, nativeViews, runInPage, type NativeView } from './helpers';
import { startTestServer } from './test-server';

let origin: string;
let closeServer: () => void;

test.beforeAll(async () => {
  ({ origin, close: closeServer } = await startTestServer());
});

test.afterAll(() => closeServer());

async function openTile(page: Page, x: number, y: number, path: string): Promise<string> {
  const before = await page.locator('.tile').count();
  await page.mouse.dblclick(x, y);
  const input = page.locator('.tile__input:focus');
  await input.fill(`${origin}${path}`);
  await input.press('Enter');
  await expect(page.locator('.tile')).toHaveCount(before + 1);
  const id = await page.locator('.tile').nth(before).getAttribute('data-tile-id');
  if (!id) throw new Error('tile without id');
  return id;
}

async function view(app: ElectronApplication, path: string): Promise<NativeView> {
  const found = (await nativeViews(app)).find((candidate) => candidate.url.endsWith(path));
  if (!found) throw new Error(`no page view for ${path}`);
  return found;
}

const seen = async (app: ElectronApplication) =>
  (await runInPage(app, '/viewport', 'innerWidth + " " + navigator.userAgent')) as string;

test('a tile switches between desktop and mobile layouts', async () => {
  const { app, page } = await launchApp();
  const id = await openTile(page, 640, 400, '/viewport');
  const tile = page.locator(`.tile[data-tile-id="${id}"]`);
  await expect(page.locator(`[data-label-for="${id}"]`)).toContainText('Easel Viewport');

  // Desktop: laptop-width layout, a desktop browser's user agent (no app names in it).
  await expect
    .poll(async () => Number((await seen(app)).split(' ')[0]))
    .toBeGreaterThanOrEqual(1200);
  const desktopAgent = await seen(app);
  expect(desktopAgent).not.toMatch(/Electron|Easel|Mobile/);
  const desktopBox = (await tile.boundingBox())!;

  // Mobile: a phone-shaped tile, a phone-width layout and a phone's user agent.
  await tile.getByRole('button', { name: 'Mobile view' }).click();
  await expect(tile.getByRole('button', { name: 'Desktop view' })).toBeVisible();
  await expect.poll(async () => (await seen(app)).split(' ')[0]).toBe('390');
  expect(await seen(app)).toMatch(/Android.*Mobile/);
  const mobileBox = (await tile.boundingBox())!;
  expect(mobileBox.width).toBeLessThan(desktopBox.width);
  expect(mobileBox.height).toBeGreaterThan(desktopBox.height);
  expect(mobileBox.x).toBeCloseTo(desktopBox.x, 0);
  expect(mobileBox.y).toBeCloseTo(desktopBox.y, 0);

  // Expanded, a mobile tile stays phone-width and is shown at 100%.
  await tile.getByRole('button', { name: 'Expand' }).click();
  await expect(page.locator('.expanded-layer')).toHaveCount(1);
  await expect.poll(async () => (await view(app, '/viewport')).zoomFactor).toBe(1);
  expect((await view(app, '/viewport')).bounds.width).toBeLessThanOrEqual(400);
  await page.keyboard.press('Escape');
  await expect(page.locator('.expanded-layer')).toHaveCount(0);

  // Back to desktop.
  await tile.getByRole('button', { name: 'Desktop view' }).click();
  await expect
    .poll(async () => Number((await seen(app)).split(' ')[0]))
    .toBeGreaterThanOrEqual(1200);
  expect(await seen(app)).toBe(desktopAgent);
  const back = (await tile.boundingBox())!;
  expect(back.width).toBeCloseTo(desktopBox.width, 0);
  await app.close();
});

test('Escape that a page handles itself keeps its tile expanded', async () => {
  const { app, page } = await launchApp();
  const id = await openTile(page, 640, 400, '/dialog');
  const tile = page.locator(`.tile[data-tile-id="${id}"]`);
  await expect(page.locator(`[data-label-for="${id}"]`)).toContainText('Easel Dialog Page');
  await tile.getByRole('button', { name: 'Expand' }).click();
  await expect.poll(async () => (await view(app, '/dialog')).zoomFactor).toBe(1);

  await app.evaluate(({ BrowserWindow }) => {
    const layer = BrowserWindow.getAllWindows()[0]!.contentView.children[0]!;
    const contents = (layer.children[0] as Electron.WebContentsView).webContents;
    contents.focus();
    contents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    contents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
  });
  await expect.poll(async () => runInPage(app, '/dialog', 'window.__escapes')).toBe(1);
  await page.waitForTimeout(300);
  await expect(page.locator('.expanded-layer')).toHaveCount(1);

  // The shell's own Escape still restores it.
  await page.keyboard.press('Escape');
  await expect(page.locator('.expanded-layer')).toHaveCount(0);
  await app.close();
});
