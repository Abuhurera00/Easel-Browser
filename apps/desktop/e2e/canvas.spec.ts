import { resolve } from 'node:path';
import { _electron as electron, expect, test, type Page } from '@playwright/test';

const appDir = resolve(__dirname, '..');

async function tileBox(page: Page, index: number) {
  const box = await page.locator('.tile').nth(index).boundingBox();
  if (!box) throw new Error(`tile ${index} not visible`);
  return box;
}

test('canvas: select, move, resize, add and delete tiles', async () => {
  const app = await electron.launch({
    args: process.platform === 'linux' ? ['.', '--no-sandbox'] : ['.'],
    cwd: appDir,
  });
  const page = await app.firstWindow();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.locator('.tile')).toHaveCount(3);
  // Let the initial zoom-to-fit settle.
  await page.waitForTimeout(300);

  // Select by clicking.
  const before = await tileBox(page, 0);
  await page.mouse.click(before.x + 40, before.y + 60);
  await expect(page.locator('.selection')).toHaveCount(1);
  await expect(page.locator('.handle')).toHaveCount(8);

  // Move by dragging. The clicked tile is brought to the front (last in the DOM).
  await page.mouse.move(before.x + 40, before.y + 60);
  await page.mouse.down();
  await page.mouse.move(before.x + 140, before.y + 110, { steps: 8 });
  await page.mouse.up();
  const moved = await tileBox(page, 2);
  expect(moved.x).toBeCloseTo(before.x + 100, 0);
  expect(moved.y).toBeCloseTo(before.y + 50, 0);

  // Resize from the bottom-right handle.
  const handle = await page.locator('.handle--se').boundingBox();
  if (!handle) throw new Error('resize handle not visible');
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + 60, handle.y + 40, { steps: 8 });
  await page.mouse.up();
  const resized = await tileBox(page, 2);
  expect(resized.width).toBeGreaterThan(moved.width + 40);
  expect(resized.height).toBeGreaterThan(moved.height + 25);

  // Box-select everything.
  await page.mouse.move(5, 5);
  await page.mouse.down();
  await page.mouse.move(1275, 700, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator('.selection')).toHaveCount(3);

  // Add with N, delete selection with Delete.
  await page.keyboard.press('Escape');
  await page.keyboard.press('n');
  await expect(page.locator('.tile')).toHaveCount(4);
  await page.keyboard.press('Delete');
  await expect(page.locator('.tile')).toHaveCount(3);

  // Zoom in with Ctrl + wheel.
  const zoomLabel = page.locator('.toolbar__zoom');
  const zoomBefore = await zoomLabel.textContent();
  await page.mouse.move(640, 400);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -300);
  await page.keyboard.up('Control');
  await expect(zoomLabel).not.toHaveText(zoomBefore ?? '');

  await page.screenshot({ path: resolve(appDir, 'test-results/canvas.png') });
  await app.close();
});
