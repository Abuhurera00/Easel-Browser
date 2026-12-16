import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { launchApp, mod, nativeViews } from './helpers';
import { startTestServer } from './test-server';

let origin: string;
let closeServer: () => void;

test.beforeAll(async () => {
  ({ origin, close: closeServer } = await startTestServer());
});

test.afterAll(() => closeServer());

const spaceNames = (page: Page) => page.locator('.space__name').allTextContents();
const activeSpace = (page: Page) => page.locator('.space[aria-selected="true"] .space__name');

async function openTile(page: Page, path: string, title: string) {
  await page.mouse.dblclick(400, 340);
  const input = page.locator('.tile__input');
  await input.fill(`${origin}${path}`);
  await input.press('Enter');
  await expect(page.locator('.tile-label__title')).toHaveText(title);
}

test('spaces keep their own tiles, switch with Ctrl+number and survive a restart', async () => {
  // Starts the app more than once; slow CI machines (macOS) need the extra time.
  test.setTimeout(120_000);
  const profile = mkdtempSync(join(tmpdir(), 'easel-spaces-'));
  const env = { EASEL_USER_DATA_DIR: profile };
  let { app, page } = await launchApp(env);

  await expect(activeSpace(page)).toHaveText('Home');
  await openTile(page, '/one', 'Easel Test One');
  // The rail lists the tile, and jumps to it.
  await expect(page.locator('.rail__item[data-rail-for]')).toHaveCount(1);
  await page.locator('.canvas').click({ position: { x: 900, y: 600 } });
  await expect(page.locator('.tile--selected')).toHaveCount(0);
  await page.locator('.rail__item[data-rail-for]').click();
  await expect(page.locator('.tile--selected')).toHaveCount(1);

  // A new space starts empty, and the first space's page goes away.
  await page.getByRole('button', { name: 'New space' }).click();
  await expect(activeSpace(page)).toHaveText('Space 2');
  await expect(page.locator('.tile')).toHaveCount(0);
  await expect.poll(async () => (await nativeViews(app)).length, { timeout: 10_000 }).toBe(0);
  await openTile(page, '/two', 'Easel Test Two');

  // Rename by double-click.
  await page.locator('.space', { hasText: 'Space 2' }).dblclick();
  const field = page.getByRole('textbox', { name: 'Space name' });
  await field.fill('Work');
  await field.press('Enter');
  expect(await spaceNames(page)).toEqual(['Home', 'Work']);

  // Ctrl+1 goes back to Home with its own tile.
  await page.keyboard.press(`${mod}+1`);
  await expect(activeSpace(page)).toHaveText('Home');
  await expect(page.locator('.tile-label__title')).toHaveText('Easel Test One');
  // Its page comes back (shown once it has loaded, its snapshot until then).
  await expect
    .poll(async () => (await nativeViews(app)).filter((view) => view.visible).length, {
      timeout: 10_000,
    })
    .toBe(1);
  await page.keyboard.press(`${mod}+2`);
  await expect(page.locator('.tile-label__title')).toHaveText('Easel Test Two');

  // Restart: same spaces, same active space, its tiles restored.
  await app.close();
  ({ app, page } = await launchApp(env));
  expect(await spaceNames(page)).toEqual(['Home', 'Work']);
  await expect(activeSpace(page)).toHaveText('Work');
  await expect(page.locator('.tile-label__title')).toHaveText('Easel Test Two');

  // The active space cannot be deleted; another one can, with its tiles.
  const ids = await page
    .locator('.space-item')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-space-id')));
  const [homeId, workId] = ids;
  // Calls the shell's API directly: it refuses the active space, whatever the UI does.
  const remove = (id: string | null | undefined) =>
    page.evaluate(
      (spaceId) =>
        (
          globalThis as unknown as {
            easel: { spaces: { remove(id: string): Promise<boolean> } };
          }
        ).easel.spaces.remove(spaceId),
      id ?? '',
    );
  expect(await remove(workId)).toBe(false);
  expect(await remove(homeId)).toBe(true);
  await app.close();
  ({ app, page } = await launchApp(env));
  expect(await spaceNames(page)).toEqual(['Work']);
  await app.close();
});

test('theme switch cycles System, Light, Dark and is remembered', async () => {
  // Starts the app more than once; slow CI machines (macOS) need the extra time.
  test.setTimeout(120_000);
  const profile = mkdtempSync(join(tmpdir(), 'easel-theme-'));
  const env = { EASEL_USER_DATA_DIR: profile };
  let { app, page } = await launchApp(env);
  // Playwright pins prefers-color-scheme to light by default; let the app's theme decide.
  await page.emulateMedia({ colorScheme: null });
  const source = () => app.evaluate(({ nativeTheme }) => nativeTheme.themeSource);
  // Reads the --paper colour token, which the theme decides.
  const paper = () =>
    page.locator('html').evaluate((html) =>
      (
        html.ownerDocument.defaultView as unknown as {
          getComputedStyle(node: unknown): { getPropertyValue(name: string): string };
        }
      )
        .getComputedStyle(html)
        .getPropertyValue('--paper')
        .trim(),
    );

  expect(await source()).toBe('system');
  const toggle = page.locator('.theme-toggle');
  await toggle.click();
  await expect.poll(source).toBe('light');
  await expect.poll(paper).toBe('#f3f3f1');
  await toggle.click();
  await expect.poll(source).toBe('dark');
  await expect.poll(paper).toBe('#101012');

  await app.close();
  ({ app, page } = await launchApp(env));
  await page.emulateMedia({ colorScheme: null });
  expect(await source()).toBe('dark');
  await expect.poll(paper).toBe('#101012');
  await app.close();
});
