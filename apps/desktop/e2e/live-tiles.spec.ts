import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { appDir, launchApp, mod, nativeViews, runInPage } from './helpers';
import { startTestServer } from './test-server';

let origin: string;
let closeServer: () => void;

test.beforeAll(async () => {
  ({ origin, close: closeServer } = await startTestServer());
});

test.afterAll(() => closeServer());

test('live tiles: load pages, follow the canvas, open links as tiles', async () => {
  const { app, page } = await launchApp();

  // New tile, type an address (no scheme), page loads.
  await page.mouse.dblclick(400, 320);
  const input = page.locator('.tile__input');
  await expect(input).toBeFocused();
  await input.fill(`${origin}/one`);
  await input.press('Enter');
  await expect(page.locator('.tile-label__title')).toHaveText('Easel Test One');

  // The native page view sits exactly over the tile body.
  const body = await page.locator('.tile__body').boundingBox();
  if (!body) throw new Error('tile body not visible');
  let [view] = await nativeViews(app);
  expect(view?.visible).toBe(true);
  expect(view?.url).toBe(`http://${origin}/one`);
  expect(Math.abs((view?.bounds.x ?? 0) - body.x)).toBeLessThanOrEqual(3);
  expect(Math.abs((view?.bounds.y ?? 0) - body.y)).toBeLessThanOrEqual(3);
  expect(Math.abs((view?.bounds.width ?? 0) - body.width)).toBeLessThanOrEqual(3);
  expect(Math.abs((view?.bounds.height ?? 0) - body.height)).toBeLessThanOrEqual(3);

  // Panning the canvas moves the page with it. Sideways, to the right: that keeps the page
  // clear of the floating controls, which a page under them steps back from.
  const xBefore = view?.bounds.x ?? 0;
  await page.mouse.move(1200, 400);
  await page.mouse.wheel(-200, 0);
  await expect
    .poll(async () => (await nativeViews(app))[0]?.bounds.x)
    .toBeGreaterThan(xBefore + 100);

  // Zooming the canvas zooms the page by the same factor (times the scale that fits a desktop
  // layout, 1200px wide, into the tile's 798px page).
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, 300);
  await page.keyboard.up('Control');
  const zoomPercent = async () =>
    Number.parseInt((await page.locator('.toolbar__zoom').textContent()) ?? '', 10);
  // Wheel events can arrive a little later than the call returns (seen on macOS runners).
  await expect.poll(zoomPercent).toBeLessThan(100);
  // The zoom glides; wait until it has come to rest.
  let settled = 0;
  await expect
    .poll(async () => {
      const before = await zoomPercent();
      await page.waitForTimeout(250);
      settled = await zoomPercent();
      return settled === before;
    })
    .toBe(true);
  const zoom = settled / 100;
  await expect
    .poll(async () => (await nativeViews(app))[0]?.zoomFactor ?? 0)
    .toBeCloseTo(Math.max(zoom * (798 / 1200), 0.25), 1);

  // Zooming far out hides the live page and shows the title instead.
  for (let i = 0; i < 6; i += 1) await page.keyboard.press(`${mod}+-`);
  await expect.poll(async () => (await nativeViews(app))[0]?.visible).toBe(false);
  await expect(page.locator('.tile__body')).toHaveAttribute('data-state', 'snapshot');
  // Zoom to fit brings it back, clear of the floating controls, and live again.
  await page.keyboard.press('Shift+1');
  await expect.poll(async () => (await nativeViews(app))[0]?.visible).toBe(true);
  await page.keyboard.press(`${mod}+0`);

  // A target=_blank link opens a new tile beside its parent.
  const parentId = await page.locator('.tile').first().getAttribute('data-tile-id');
  await runInPage(app, '/one', "document.getElementById('new').click()");
  await expect(page.locator('.tile')).toHaveCount(2);
  const childId = await page
    .locator(`.tile:not([data-tile-id="${parentId}"])`)
    .getAttribute('data-tile-id');
  const parentTile = page.locator(`.tile[data-tile-id="${parentId}"]`);
  const childTile = page.locator(`.tile[data-tile-id="${childId}"]`);
  const label = (id: string | null) => page.locator(`[data-label-for="${id}"] .tile-label__title`);
  await expect(label(childId)).toHaveText('Easel Test Two');
  const [parentBox, childBox] = await Promise.all([
    parentTile.boundingBox(),
    childTile.boundingBox(),
  ]);
  expect(childBox!.x).toBeGreaterThan(parentBox!.x + parentBox!.width);
  expect(await nativeViews(app)).toHaveLength(2);

  // Bring everything into view.
  await page.keyboard.press('Shift+Digit1');
  await expect(parentTile.locator('.tile__bar')).toBeInViewport();

  // In-page navigation, then the tile's Back button.
  await runInPage(app, '/one', "document.getElementById('same').click()");
  await expect(label(parentId)).toHaveText('Easel Test Three');
  // Wait until the navigation has fully finished (no spinner) before going back.
  await expect(page.locator(`[data-label-for="${parentId}"] .tile-label__spinner`)).toHaveCount(0);
  await expect(parentTile.getByRole('button', { name: 'Back' })).toBeEnabled();
  await parentTile.getByRole('button', { name: 'Back' }).click();
  await expect(label(parentId)).toHaveText('Easel Test One');
  await expect(parentTile.getByRole('button', { name: 'Forward' })).toBeEnabled();

  // Typing a new address in an existing tile navigates it.
  const childInput = childTile.locator('.tile__input');
  await childInput.fill(`http://${origin}/three`);
  await childInput.press('Enter');
  await expect(label(childId)).toHaveText('Easel Test Three');

  // Deleting a tile destroys its page view.
  await childTile.getByRole('button', { name: 'Reload' }).click();
  await expect(page.locator('.selection')).toHaveCount(1);
  await page.keyboard.press('Delete');
  await expect(page.locator('.tile')).toHaveCount(1);
  await expect.poll(async () => (await nativeViews(app)).length).toBe(1);

  await page.screenshot({ path: resolve(appDir, 'test-results/live-tiles.png') });
  view = (await nativeViews(app))[0];
  expect(view?.visible).toBe(true);
  await app.close();
});
