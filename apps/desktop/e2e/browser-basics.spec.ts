import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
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

/** Press a key inside a live page, as if the page had keyboard focus. */
function pressInPage(app: ElectronApplication, urlPart: string, keyCode: string) {
  return app.evaluate(
    ({ BrowserWindow }, { urlPart, keyCode, mac }) => {
      const [window] = BrowserWindow.getAllWindows();
      const view = (window?.contentView.children[0]?.children ?? []).find((child) =>
        (child as Electron.WebContentsView).webContents.getURL().includes(urlPart),
      ) as Electron.WebContentsView | undefined;
      if (!view) throw new Error(`no page matching ${urlPart}`);
      view.webContents.focus();
      view.webContents.sendInputEvent({
        type: 'keyDown',
        keyCode,
        modifiers: [mac ? 'meta' : 'control'],
      });
    },
    { urlPart, keyCode, mac: process.platform === 'darwin' },
  );
}

function devtoolsOpen(app: ElectronApplication, urlPart: string) {
  return app.evaluate(({ BrowserWindow }, urlPart) => {
    const [window] = BrowserWindow.getAllWindows();
    const view = (window?.contentView.children[0]?.children ?? []).find((child) =>
      (child as Electron.WebContentsView).webContents.getURL().includes(urlPart),
    ) as Electron.WebContentsView | undefined;
    return view?.webContents.isDevToolsOpened() ?? false;
  }, urlPart);
}

test('browser basics: find, shortcuts, palette, history, permissions, downloads, devtools', async () => {
  const downloadsDir = mkdtempSync(join(tmpdir(), 'easel-downloads-'));
  const profile = mkdtempSync(join(tmpdir(), 'easel-basics-'));
  const env = { EASEL_DOWNLOADS_DIR: downloadsDir, EASEL_USER_DATA_DIR: profile };
  let { app, page } = await launchApp(env);

  // Page views live in a layer clipped to the canvas, so they never cover the bottom bar.
  const canvasBox = await page.locator('.canvas').boundingBox();
  await expect
    .poll(() =>
      app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0]?.contentView.children[0]?.getBounds(),
      ),
    )
    .toEqual({
      x: canvasBox!.x,
      y: canvasBox!.y,
      width: canvasBox!.width,
      height: canvasBox!.height,
    });
  await expect(page.locator('.bottom-bar .toolbar')).toBeVisible();

  // A tile with a page to search.
  await page.mouse.dblclick(400, 360);
  await page.locator('.tile__input').fill(`${origin}/find`);
  await page.locator('.tile__input').press('Enter');
  const findId = await page.locator('.tile').first().getAttribute('data-tile-id');
  await expect(label(page, findId)).toHaveText('Easel Find Page');

  // Find in page (shortcut from the shell, with the tile selected).
  await page.locator(`[data-label-for="${findId}"]`).click();
  await page.keyboard.press(`${mod}+f`);
  const findInput = page.getByLabel('Find in page');
  await expect(findInput).toBeFocused();
  await findInput.fill('apple');
  await expect(page.locator('.find-bar__count')).toHaveText('1/3');
  await findInput.press('Enter');
  await expect(page.locator('.find-bar__count')).toHaveText('2/3');
  await findInput.press('Shift+Enter');
  await expect(page.locator('.find-bar__count')).toHaveText('1/3');
  await findInput.press('Escape');
  await expect(page.locator('.find-bar')).toHaveCount(0);
  await expect(page.getByLabel('Address')).toHaveCount(1);

  // App shortcuts work while the page itself has keyboard focus: Ctrl+K opens the palette.
  await pressInPage(app, '/find', 'K');
  const palette = page.getByLabel('Search tiles and history');
  await expect(palette).toBeFocused();
  await palette.fill(`${origin}/two`);
  await expect(page.locator('.palette__item--active .palette__label')).toContainText('Go to');
  await palette.press('Enter');
  await expect(page.locator('.palette')).toHaveCount(0);
  await expect(page.locator('.tile')).toHaveCount(2);
  const twoId = await page
    .locator(`.tile:not([data-tile-id="${findId}"])`)
    .getAttribute('data-tile-id');
  await expect(label(page, twoId)).toHaveText('Easel Test Two');

  // Ctrl+W closes the selected tile; the page stays in history.
  await page.locator(`[data-label-for="${twoId}"]`).click();
  await page.keyboard.press(`${mod}+w`);
  await expect(page.locator('.tile')).toHaveCount(1);

  await page.keyboard.press(`${mod}+k`);
  await palette.fill('test two');
  const historyItem = page.locator('.palette__item', { hasText: 'Easel Test Two' });
  await expect(historyItem.locator('.palette__detail')).toContainText('History');
  // Open tiles are offered too, and choosing one closes the palette.
  await palette.fill('find page');
  await expect(page.locator('.palette__item--active .palette__detail')).toContainText('Open tile');
  await palette.press('Enter');
  await expect(page.locator('.palette')).toHaveCount(0);

  // Permission prompt: asked once, remembered afterwards.
  await runInPage(
    app,
    '/find',
    'Notification.requestPermission().then((result) => { window.__permission = result; }); 0',
  );
  const prompt = page.locator(`[data-permission-for="${findId}"]`);
  await expect(prompt).toContainText('wants to show notifications');
  await prompt.getByRole('button', { name: 'Allow' }).click();
  await expect(prompt).toHaveCount(0);
  await expect.poll(() => runInPage(app, '/find', 'window.__permission')).toBe('granted');
  await runInPage(app, '/find', 'Notification.permission').then((value) =>
    expect(value).toBe('granted'),
  );

  // Downloads go to the downloads folder and show in the panel.
  await runInPage(
    app,
    '/find',
    "const a = document.createElement('a'); a.href = '/file.txt'; document.body.append(a); a.click(); 0",
  );
  const downloadsButton = page.locator('.downloads__button');
  await expect(downloadsButton).toBeVisible();
  await downloadsButton.click();
  const item = page.locator('.download', { hasText: 'easel-test.txt' });
  await expect(item).toHaveAttribute('data-state', 'completed');
  await expect(item.getByRole('button', { name: 'Show in folder' })).toBeVisible();
  const saved = join(downloadsDir, 'easel-test.txt');
  expect(existsSync(saved)).toBe(true);
  expect(readFileSync(saved, 'utf8')).toBe('downloaded by easel');
  await downloadsButton.click();
  await expect(page.locator('.downloads__panel')).toHaveCount(0);

  // Developer tools for the selected tile.
  await page.locator(`[data-label-for="${findId}"]`).click();
  await page.keyboard.press('F12');
  await expect.poll(() => devtoolsOpen(app, '/find')).toBe(true);
  await page.keyboard.press('F12');
  await expect.poll(() => devtoolsOpen(app, '/find')).toBe(false);

  // Right-click menu on a link: capture the menu instead of showing it, then use an item.
  const menu = await app.evaluate(({ BrowserWindow, Menu }, link) => {
    const [window] = BrowserWindow.getAllWindows();
    const view = window?.contentView.children[0]?.children[0] as
      Electron.WebContentsView | undefined;
    const original = Menu.prototype.popup;
    let captured: Electron.Menu | undefined;
    Menu.prototype.popup = function (this: Electron.Menu) {
      // eslint-disable-next-line @typescript-eslint/no-this-alias -- capture the menu being shown
      captured = this;
    };
    view?.webContents.emit(
      'context-menu',
      {},
      {
        x: 10,
        y: 10,
        linkURL: link,
        srcURL: '',
        mediaType: 'none',
        isEditable: false,
        selectionText: '',
        editFlags: {},
      },
    );
    Menu.prototype.popup = original;
    const labels = captured?.items.map((item) => item.label) ?? [];
    captured?.items.find((item) => item.label === 'Open link in new tile')?.click();
    return labels;
  }, `http://${origin}/three`);
  expect(menu).toEqual(
    expect.arrayContaining(['Open link in new tile', 'Copy link address', 'Reload', 'Inspect']),
  );
  await expect(page.locator('.tile')).toHaveCount(2);
  await expect(page.locator('.tile-label__title', { hasText: 'Easel Test Three' })).toHaveCount(1);

  // Clicking inside a page selects its tile.
  await page.keyboard.press('Escape');
  await expect(page.locator('.tile--selected')).toHaveCount(0);
  await app.evaluate(({ BrowserWindow }) => {
    const [window] = BrowserWindow.getAllWindows();
    const view = window?.contentView.children[0]?.children[0] as
      Electron.WebContentsView | undefined;
    for (const type of ['mouseDown', 'mouseUp'] as const) {
      view?.webContents.sendInputEvent({ type, x: 20, y: 20, button: 'left', clickCount: 1 });
    }
  });
  await expect(page.locator(`.tile--selected[data-tile-id="${findId}"]`)).toHaveCount(1);

  await app.close();

  // The downloads list is still there after a restart.
  ({ app, page } = await launchApp(env));
  await page.locator('.downloads__button').click();
  const restored = page.locator('.download', { hasText: 'easel-test.txt' });
  await expect(restored).toHaveAttribute('data-state', 'completed');
  await page.getByRole('button', { name: 'Clear' }).click();
  await expect(page.locator('.download')).toHaveCount(0);
  // Closing the (now empty) panel lets the restored page show again.
  await expect
    .poll(async () => (await nativeViews(app)).some((view) => view.visible), { timeout: 10_000 })
    .toBe(true);
  await app.close();
});
