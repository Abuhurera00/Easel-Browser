import { expect, test, type Page } from '@playwright/test';
import { launchApp, mod } from './helpers';
import { startTestServer } from './test-server';

let origin: string;
let closeServer: () => void;

test.beforeAll(async () => {
  ({ origin, close: closeServer } = await startTestServer());
});

test.afterAll(() => closeServer());

async function openTile(page: Page, x: number, y: number, path: string) {
  const before = await page.locator('.tile').count();
  await page.mouse.dblclick(x, y);
  const input = page.locator('.tile__input:focus');
  await input.fill(`${origin}${path}`);
  await input.press('Enter');
  await expect(page.locator('.tile')).toHaveCount(before + 1);
}

test('tabs close from the tab column on hover', async () => {
  const { app, page } = await launchApp();
  await page.keyboard.press(`${mod}+-`);
  await page.keyboard.press(`${mod}+-`);
  await openTile(page, 360, 300, '/one');
  await openTile(page, 920, 420, '/two');
  const entries = page.locator('.rail__entry');
  await expect(entries).toHaveCount(2);

  // The close button only shows on hover.
  const close = entries.first().locator('.rail__close');
  await expect(close).toHaveCSS('opacity', '0');
  await entries.first().hover();
  await expect(close).toHaveCSS('opacity', '1');
  await close.click();
  await expect(page.locator('.tile')).toHaveCount(1);
  await expect(entries).toHaveCount(1);

  // Middle-click closes too.
  await entries.first().locator('.rail__item').click({ button: 'middle' });
  await expect(page.locator('.tile')).toHaveCount(0);
  await app.close();
});

test('spaces: pick an icon, delete with the app dialog', async () => {
  const { app, page } = await launchApp();
  await page.getByRole('button', { name: 'New space' }).click();
  await expect(page.locator('.space-item')).toHaveCount(2);
  const work = page.locator('.space-item').nth(1);

  // Right-click opens the app's own menu, with the icon grid.
  await work.locator('.space').click({ button: 'right' });
  const menu = page.locator('.space-menu');
  await expect(menu).toBeVisible();
  await menu.getByRole('radio', { name: 'Music' }).click();
  await expect(menu.getByRole('radio', { name: 'Music' })).toHaveAttribute('aria-checked', 'true');
  await menu.getByRole('radio', { name: 'Green' }).click();
  await expect(work.locator('.space-badge')).toHaveClass(/space-badge--green/);
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  // The choice is saved.
  const saved = await page.evaluate(async () => {
    const easel = (
      globalThis as unknown as {
        easel: { spaces: { list(): Promise<{ spaces: { icon: string }[] }> } };
      }
    ).easel;
    return (await easel.spaces.list()).spaces.map((space) => space.icon);
  });
  expect(saved[1]).toBe('music');

  // Hover x asks first, in the app's dialog; Cancel keeps the space.
  await work.hover();
  await work.locator('.space__close').click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('Delete');
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.space-item')).toHaveCount(2);

  // Escape cancels too; confirming deletes it.
  await work.hover();
  await work.locator('.space__close').click();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await work.hover();
  await work.locator('.space__close').click();
  await dialog.getByRole('button', { name: 'Delete space' }).click();
  await expect(page.locator('.space-item')).toHaveCount(1);
  // The last space has no close button.
  await expect(page.locator('.space__close')).toHaveCount(0);
  await app.close();
});
