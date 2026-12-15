import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { launchApp, mod, nativeViews, runInPage } from './helpers';
import { startTestServer } from './test-server';

let origin: string;
let closeServer: () => void;

test.beforeAll(async () => {
  ({ origin, close: closeServer } = await startTestServer());
});

test.afterAll(() => closeServer());

const label = (page: Page, id: string | null) =>
  page.locator(`[data-label-for="${id}"] .tile-label__title`);

async function tileBoxes(page: Page, ids: readonly (string | null)[]) {
  const result: Record<string, { x: number; y: number; width: number; height: number } | null> = {};
  for (const id of ids) {
    result[id ?? ''] = await page.locator(`.tile[data-tile-id="${id}"]`).boundingBox();
  }
  return result;
}

test('persistence: tiles, trails, camera, snapshots, scroll and window survive a restart', async () => {
  // Starts the app more than once; slow CI machines (macOS) need the extra time.
  test.setTimeout(120_000);
  const profile = mkdtempSync(join(tmpdir(), 'easel-persist-'));
  const env = { EASEL_USER_DATA_DIR: profile };

  // First run: build a small board.
  let { app, page } = await launchApp(env);
  // Move and resize the window. Small CI screens may clamp it, so remember what it became.
  const windowBefore = await app.evaluate(({ BrowserWindow }) => {
    const [window] = BrowserWindow.getAllWindows();
    window?.setBounds({ x: 60, y: 40, width: 900, height: 600 });
    return window?.getNormalBounds();
  });
  await page.mouse.dblclick(320, 340);
  const input = page.locator('.tile__input');
  await input.fill(`${origin}/one`);
  await input.press('Enter');
  const parentId = await page.locator('.tile').first().getAttribute('data-tile-id');
  await expect(label(page, parentId)).toHaveText('Easel Test One');
  await input.fill(`${origin}/long`);
  await input.press('Enter');
  await expect(label(page, parentId)).toHaveText('Easel Long Page');

  await runInPage(app, '/long', 'window.scrollTo(0, 1500)');
  await runInPage(
    app,
    '/long',
    'document.body.insertAdjacentHTML(\'afterbegin\', \'<a id="n" target="_blank" href="/two">x</a>\'); document.getElementById(\'n\').click()',
  );
  await expect(page.locator('.tile')).toHaveCount(2);
  const childId = await page
    .locator(`.tile:not([data-tile-id="${parentId}"])`)
    .getAttribute('data-tile-id');
  await expect(label(page, childId)).toHaveText('Easel Test Two');

  // Move the parent by its label, then zoom out a little.
  const handle = await page.locator(`[data-label-for="${parentId}"]`).boundingBox();
  await page.mouse.move(handle!.x + 10, handle!.y + 10);
  await page.mouse.down();
  await page.mouse.move(handle!.x + 60, handle!.y + 40, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.press(`${mod}+-`);

  // Wait for snapshots of both pages and for the scroll position to be recorded.
  await expect(page.locator('.tile__snapshot')).toHaveCount(2, { timeout: 10_000 });
  await page.waitForTimeout(2_500);
  const zoomBefore = await page.locator('.toolbar__zoom').textContent();
  const boxesBefore = await tileBoxes(page, [parentId, childId]);
  const orderBefore = await page
    .locator('.tile')
    .evaluateAll((tiles) => tiles.map((t) => `${t.dataset.tileId}:${t.style.zIndex}`).sort());
  await page.waitForTimeout(600); // let the autosave debounce run
  await app.close();

  // Second run on the same profile.
  ({ app, page } = await launchApp(env));
  await expect(page.locator('.tile')).toHaveCount(2);
  await expect(page.locator('.toolbar__zoom')).toHaveText(zoomBefore ?? '');
  await expect(label(page, parentId)).toHaveText('Easel Long Page');
  await expect(label(page, childId)).toHaveText('Easel Test Two');
  await expect(page.locator(`[data-trail-to="${childId}"] .trail`)).toHaveCount(1);

  const boxesAfter = await tileBoxes(page, [parentId, childId]);
  // Stacking order survives, even as pages load and take focus.
  await page.waitForTimeout(1_000);
  expect(
    await page
      .locator('.tile')
      .evaluateAll((tiles) => tiles.map((t) => `${t.dataset.tileId}:${t.style.zIndex}`).sort()),
  ).toEqual(orderBefore);
  for (const [id, box] of Object.entries(boxesBefore)) {
    expect(box).not.toBeNull();
    expect(boxesAfter[id]?.x).toBeCloseTo(box!.x, 0);
    expect(boxesAfter[id]?.y).toBeCloseTo(box!.y, 0);
    expect(boxesAfter[id]?.width).toBeCloseTo(box!.width, 0);
  }

  // Snapshots are served from disk and actually decode.
  const snapshot = page.locator(`.tile[data-tile-id="${parentId}"] .tile__snapshot`);
  await expect(snapshot).toHaveAttribute('src', /^easel-snapshot:\/\/tile\//);
  await expect
    .poll(() =>
      snapshot.evaluate((img) => (img as unknown as { naturalWidth: number }).naturalWidth),
    )
    .toBeGreaterThan(0);

  // Visible pages wake up and the long page returns to where it was scrolled.
  await expect.poll(async () => (await nativeViews(app)).length, { timeout: 10_000 }).toBe(2);
  await expect
    .poll(async () => Number(await runInPage(app, '/long', 'window.scrollY')), { timeout: 10_000 })
    .toBeGreaterThan(1400);

  // Back/forward history survives too.
  const parentTile = page.locator(`.tile[data-tile-id="${parentId}"]`);
  await expect(parentTile.getByRole('button', { name: 'Back' })).toBeEnabled();
  await parentTile.getByRole('button', { name: 'Back' }).click();
  await expect(label(page, parentId)).toHaveText('Easel Test One');
  await expect(parentTile.getByRole('button', { name: 'Forward' })).toBeEnabled();
  await parentTile.getByRole('button', { name: 'Forward' }).click();
  await expect(label(page, parentId)).toHaveText('Easel Long Page');

  // The window comes back where it was.
  const bounds = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0]?.getNormalBounds(),
  );
  expect(bounds).toEqual(windowBefore);

  // Deleting a tile removes it for good.
  await page.locator(`[data-label-for="${childId}"]`).click();
  await page.keyboard.press('Delete');
  await expect(page.locator('.tile')).toHaveCount(1);
  await page.waitForTimeout(600);
  await app.close();

  ({ app, page } = await launchApp(env));
  await expect(page.locator('.tile')).toHaveCount(1);
  await app.close();
});
