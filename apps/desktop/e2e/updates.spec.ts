import { expect, test, type ElectronApplication } from '@playwright/test';
import { launchApp } from './helpers';

/** Pretend the updater reported a status (real checks need a published release). */
function sendStatus(app: ElectronApplication, status: object) {
  return app.evaluate(({ BrowserWindow }, status) => {
    BrowserWindow.getAllWindows()[0]?.webContents.send('update:status', status);
  }, status);
}

test('updates: the banner follows the updater status', async () => {
  const { app, page } = await launchApp();
  const banner = page.locator('.update-banner');
  await expect(banner).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (globalThis as unknown as { easel: { versions: { app: string } } }).easel.versions.app,
      ),
    )
    .toMatch(/^\d+\.\d+\.\d+/);

  await sendStatus(app, { state: 'downloading', version: '9.9.9', percent: 40 });
  await expect(banner).toContainText('Downloading Easel 9.9.9');
  await expect(banner).toContainText('40%');
  await expect(banner.getByRole('button')).toHaveCount(0);

  await sendStatus(app, { state: 'ready', version: '9.9.9' });
  await expect(banner).toContainText('Easel 9.9.9 is ready to install.');
  await expect(banner.getByRole('button', { name: 'Restart to update' })).toBeVisible();

  // "Later" hides it until something changes.
  await banner.getByRole('button', { name: 'Later' }).click();
  await expect(banner).toHaveCount(0);
  await sendStatus(app, { state: 'available', version: '10.0.0' });
  await expect(banner.getByRole('button', { name: 'Download' })).toBeVisible();

  await app.close();
});
