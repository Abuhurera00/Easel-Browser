import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { appDir, launchApp, mod } from './helpers';

async function tileBox(page: Page, index: number) {
  const box = await page.locator('.tile').nth(index).boundingBox();
  if (!box) throw new Error(`tile ${index} not visible`);
  return box;
}

test('canvas: select, move, resize, add and delete tiles', async () => {
  const { app, page } = await launchApp();
  await expect(page.locator('.empty-hint')).toBeVisible();

  // Zoom out so three new tiles fit the window side by side.
  const zoomLabel = page.locator('.toolbar__zoom');
  await page.keyboard.press(`${mod}+-`);
  await page.keyboard.press(`${mod}+-`);
  await expect(zoomLabel).toHaveText('64%');

  // Double-click empty canvas to create tiles.
  await page.mouse.dblclick(300, 220);
  await page.mouse.dblclick(900, 220);
  await page.mouse.dblclick(600, 560);
  await expect(page.locator('.tile')).toHaveCount(3);
  await page.keyboard.press('Escape');

  // Select by clicking a tile's body.
  const before = await tileBox(page, 0);
  await page.mouse.click(before.x + 40, before.y + 100);
  await expect(page.locator('.selection')).toHaveCount(1);
  await expect(page.locator('.handle')).toHaveCount(8);

  // Move by dragging. The clicked tile is brought to the front (top of the stack); its DOM
  // position stays put so a click in progress is never cancelled.
  await page.mouse.move(before.x + 40, before.y + 100);
  await page.mouse.down();
  await page.mouse.move(before.x + 140, before.y + 150, { steps: 8 });
  await page.mouse.up();
  const moved = await tileBox(page, 0);
  await expect(page.locator('.tile').nth(0)).toHaveCSS('z-index', '2');
  expect(moved.x).toBeCloseTo(before.x + 100, 0);
  expect(moved.y).toBeCloseTo(before.y + 50, 0);

  // Resize from the bottom-right handle.
  const handle = await page.locator('.handle--se').boundingBox();
  if (!handle) throw new Error('resize handle not visible');
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + 60, handle.y + 40, { steps: 8 });
  await page.mouse.up();
  const resized = await tileBox(page, 0);
  expect(resized.width).toBeGreaterThan(moved.width + 40);
  expect(resized.height).toBeGreaterThan(moved.height + 25);

  // Box-select everything.
  await page.mouse.move(70, 50); // right of the tab column, below the window's drag area
  await page.mouse.down();
  await page.mouse.move(1275, 740, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator('.selection')).toHaveCount(3);

  // Add with N (its address bar takes focus), leave the bar with Esc, delete with Delete.
  await page.keyboard.press('Escape');
  await page.keyboard.press('n');
  await expect(page.locator('.tile')).toHaveCount(4);
  await expect(page.locator('.tile__input').last()).toBeFocused();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Delete');
  await expect(page.locator('.tile')).toHaveCount(3);

  // Zoom in with Ctrl + wheel.
  await expect(zoomLabel).toHaveText('64%');
  await page.mouse.move(1200, 80);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -300);
  await page.keyboard.up('Control');
  await expect(zoomLabel).not.toHaveText('64%');

  await page.screenshot({ path: resolve(appDir, 'test-results/canvas.png') });
  await app.close();
});
