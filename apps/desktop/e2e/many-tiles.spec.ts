import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { appDir, launchApp, nativeViews, runInPage } from './helpers';
import { startTestServer } from './test-server';

let origin: string;
let closeServer: () => void;

test.beforeAll(async () => {
  ({ origin, close: closeServer } = await startTestServer());
});

test.afterAll(() => closeServer());

const tileById = (page: Page, id: string | null) => page.locator(`.tile[data-tile-id="${id}"]`);
const labelById = (page: Page, id: string | null) => page.locator(`[data-label-for="${id}"]`);
const stateOf = (page: Page, id: string | null) =>
  tileById(page, id).locator('.tile__body').getAttribute('data-state');

test('many tiles: snapshots, covering, trails, focus mode, hibernation', async () => {
  const { app, page } = await launchApp({ EASEL_HIBERNATE_MS: '1500' });

  await page.mouse.dblclick(330, 330);
  const input = page.locator('.tile__input');
  await input.fill(`${origin}/one`);
  await input.press('Enter');
  const parentId = await page.locator('.tile').first().getAttribute('data-tile-id');
  await expect(labelById(page, parentId)).toContainText('Easel Test One');

  // A snapshot arrives shortly after the page finishes loading.
  const snapshot = tileById(page, parentId).locator('.tile__snapshot');
  await expect(snapshot).toHaveAttribute('src', /^easel-snapshot:\/\/tile\//, { timeout: 10_000 });
  expect(await stateOf(page, parentId)).toBe('live');

  // A link opens a child tile, joined to its parent by a trail.
  await runInPage(app, '/one', "document.getElementById('new').click()");
  await expect(page.locator('.tile')).toHaveCount(2);
  const childId = await page
    .locator(`.tile:not([data-tile-id="${parentId}"])`)
    .getAttribute('data-tile-id');
  await expect(labelById(page, childId)).toContainText('Easel Test Two');
  await expect(page.locator(`[data-trail-to="${childId}"] .trail`)).toHaveCount(1);

  // Fit both tiles on screen, then drag the parent by its label on top of the child.
  await page.keyboard.press('Shift+Digit1');
  await expect.poll(() => stateOf(page, childId)).toBe('live');
  const parentLabel = await labelById(page, parentId).boundingBox();
  const childBox = await tileById(page, childId).boundingBox();
  await page.mouse.move(parentLabel!.x + 10, parentLabel!.y + 10);
  await page.mouse.down();
  await page.mouse.move(childBox!.x + 40, childBox!.y - 10, { steps: 10 });
  await page.mouse.up();

  // The covered child shows its snapshot; its native page is hidden.
  await expect.poll(() => stateOf(page, childId)).toBe('snapshot');
  await expect
    .poll(async () => (await nativeViews(app)).filter((view) => view.visible).length)
    .toBe(1);

  // Focus mode: Enter fills the window with the selected tile, Esc returns.
  const zoomLabel = page.locator('.toolbar__zoom');
  const zoomBefore = await zoomLabel.textContent();
  await page.keyboard.press('Enter');
  const canvasBox = (await page.locator('.canvas').boundingBox())!;
  // The tile fills the canvas in one direction (whichever its shape allows).
  await expect
    .poll(async () => {
      const box = await tileById(page, parentId).boundingBox();
      return box ? Math.max(box.width / canvasBox.width, box.height / canvasBox.height) : 0;
    })
    .toBeGreaterThan(0.85);
  await page.keyboard.press('Escape');
  await expect(zoomLabel).toHaveText(zoomBefore ?? '');
  // The board ignores scrolling until the tile has gone back into place.
  await expect(page.locator('.expanded-layer')).toHaveCount(0);

  // Pan everything far away: hidden pages are unloaded after the (shortened) timeout.
  // Scroll events go straight to the canvas: a fixed screen point can land on a page or
  // outside a smaller window (macOS runners), and this step is about hibernation, not input.
  await page.locator('.canvas').evaluate((canvas) => {
    for (let i = 0; i < 10; i += 1) {
      canvas.dispatchEvent(
        new (
          canvas.ownerDocument.defaultView as unknown as {
            WheelEvent: new (type: string, init: object) => Event;
          }
        ).WheelEvent('wheel', {
          deltaY: 2000,
          clientX: 20,
          clientY: 20,
          bubbles: true,
          cancelable: true,
        }),
      );
    }
  });
  await expect.poll(async () => (await nativeViews(app)).length, { timeout: 10_000 }).toBe(0);
  expect(await stateOf(page, parentId)).toBe('hibernated');

  // Coming back wakes up the visible page. The child is still covered, so it stays asleep
  // and keeps showing its snapshot.
  await page.keyboard.press('Shift+Digit1');
  await expect.poll(async () => (await nativeViews(app)).length, { timeout: 10_000 }).toBe(1);
  await expect.poll(() => stateOf(page, parentId)).toBe('live');
  await expect(labelById(page, parentId)).toContainText('Easel Test One');
  expect(await stateOf(page, childId)).toBe('hibernated');
  await expect(tileById(page, childId).locator('.tile__snapshot')).toHaveAttribute(
    'src',
    /^easel-snapshot:\/\/tile\//,
  );

  await page.screenshot({ path: resolve(appDir, 'test-results/many-tiles.png') });
  await app.close();
});
