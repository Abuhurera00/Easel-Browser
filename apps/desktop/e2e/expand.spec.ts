import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { launchApp, mod, nativeViews, runInPage, type NativeView } from './helpers';
import { startTestServer } from './test-server';

let origin: string;
let closeServer: () => void;

test.beforeAll(async () => {
  ({ origin, close: closeServer } = await startTestServer());
});

test.afterAll(() => closeServer());

const tileById = (page: Page, id: string | null) => page.locator(`.tile[data-tile-id="${id}"]`);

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

/** Press Escape inside a live page, as if the page had keyboard focus. */
function escapeInPage(app: ElectronApplication, path: string) {
  return app.evaluate(({ BrowserWindow }, path) => {
    const [window] = BrowserWindow.getAllWindows();
    const page = (window?.contentView.children[0]?.children ?? []).find((child) =>
      (child as Electron.WebContentsView).webContents.getURL().endsWith(path),
    ) as Electron.WebContentsView | undefined;
    if (!page) throw new Error(`no page matching ${path}`);
    page.webContents.focus();
    page.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    page.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
  }, path);
}

/**
 * Page zoom of a desktop tile on the board at 51.2%: the canvas zoom times the scale that fits
 * a 1200px-wide desktop layout into the tile's 798px page.
 */
const BOARD_PAGE_ZOOM = 0.512 * (798 / 1200);

/**
 * The long page is the same document (its marker survives) at the same place: 500px down, give
 * or take the few pixels a fractional page zoom can round it by.
 */
async function expectSameDocument(app: ElectronApplication) {
  const [marker, scrollY] = (await runInPage(
    app,
    '/long',
    '[window.__marker, window.scrollY]',
  )) as [number, number];
  expect(marker).toBe(7);
  expect(Math.abs(scrollY - 500)).toBeLessThanOrEqual(4);
}

test('expand and restore one tile without touching the board or a same-origin sibling', async () => {
  const { app, page } = await launchApp();

  // Room for two tiles side by side.
  const zoomLabel = page.locator('.toolbar__zoom');
  await page.keyboard.press(`${mod}+-`);
  await page.keyboard.press(`${mod}+-`);
  await expect(zoomLabel).toHaveText('64%');

  // Two pages from the same origin: Chromium would normally share their zoom level.
  const longId = await openTile(page, 340, 300, '/long');
  const oneId = await openTile(page, 900, 330, '/one');
  await expect(page.locator(`[data-label-for="${oneId}"]`)).toContainText('Easel Test One');
  await expect(page.locator(`[data-label-for="${longId}"]`)).toContainText('Easel Long Page');

  // A board zoom that differs from the expanded page's (which is 100%).
  await page.keyboard.press(`${mod}+-`);
  await expect(zoomLabel).toHaveText('51%');
  await expect
    .poll(async () => (await view(app, '/one')).zoomFactor)
    .toBeCloseTo(BOARD_PAGE_ZOOM, 2);
  await expect.poll(async () => (await view(app, '/long')).visible).toBe(true);

  // Page state that only survives if the same WebContents is kept alive.
  await runInPage(app, '/long', 'window.__marker = 7; window.scrollTo(0, 500); 0');
  const longBefore = await view(app, '/long');
  const siblingBefore = await view(app, '/one');
  const siblingBox = await tileById(page, oneId).boundingBox();
  const viewCount = (await nativeViews(app)).length;

  await tileById(page, longId).getByRole('button', { name: 'Expand' }).click();
  const canvas = (await page.locator('.canvas').boundingBox())!;
  await expect
    .poll(async () => {
      const expanded = await view(app, '/long');
      return expanded.visible && expanded.zoomFactor === 1 && expanded.bounds.width;
    })
    .toBeGreaterThan(canvas.width * 0.9);
  await expect(tileById(page, longId).getByRole('button', { name: 'Restore' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // Nothing else moved: board zoom, the sibling's tile, its page bounds and its page zoom.
  await expect(zoomLabel).toHaveText('51%');
  expect(await tileById(page, oneId).boundingBox()).toEqual(siblingBox);
  const siblingOpen = await view(app, '/one');
  expect(siblingOpen.zoomFactor).toBeCloseTo(BOARD_PAGE_ZOOM, 2);
  expect(siblingOpen.bounds).toEqual(siblingBefore.bounds);
  expect((await nativeViews(app)).length).toBe(viewCount);
  await expectSameDocument(app);

  // Expanded state is presentation only: the saved board keeps the tile's own geometry.
  await page.waitForTimeout(700);
  const saved = await page.evaluate(async (id) => {
    const { easel } = globalThis as unknown as {
      easel: {
        spaces: { list(): Promise<{ activeId: string }> };
        board: {
          load(id: string): Promise<{ tiles: { id: string; width: number; height: number }[] }>;
        };
      };
    };
    const { activeId } = await easel.spaces.list();
    const board = await easel.board.load(activeId);
    return board.tiles.find((tile) => tile.id === id);
  }, longId);
  expect(saved).toMatchObject({ width: 800, height: 560 });

  // Escape pressed inside the live page puts it back where it was.
  await escapeInPage(app, '/long');
  await expect(page.locator('.expanded-layer')).toHaveCount(0);
  await expect
    .poll(async () => {
      const restored = await view(app, '/long');
      return restored.visible && restored.zoomFactor;
    })
    .toBeCloseTo(BOARD_PAGE_ZOOM, 2);
  expect((await view(app, '/long')).bounds).toEqual(longBefore.bounds);
  await expectSameDocument(app);
  await expect(tileById(page, longId).getByRole('button', { name: 'Expand' })).toBeVisible();

  // Enter expands the selected tile from the shell too, and Escape there restores it.
  await page.locator(`[data-label-for="${oneId}"] .tile-label__title`).click();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await view(app, '/one')).zoomFactor).toBe(1);
  expect((await view(app, '/long')).zoomFactor).toBeCloseTo(BOARD_PAGE_ZOOM, 2);
  await page.keyboard.press('Escape');
  await expect(page.locator('.expanded-layer')).toHaveCount(0);
  await expect
    .poll(async () => (await view(app, '/one')).zoomFactor)
    .toBeCloseTo(BOARD_PAGE_ZOOM, 2);

  // Quick toggles settle on the last request.
  const toggle = tileById(page, longId).locator('.tile__bar button[aria-pressed]');
  for (let i = 0; i < 3; i += 1) await toggle.click();
  await expect.poll(async () => (await view(app, '/long')).zoomFactor).toBe(1);
  await expect(page.locator('.expanded-layer')).toHaveCount(1);

  // Closing the expanded tile leaves the board as it was.
  await page.keyboard.press(`${mod}+w`);
  await expect(page.locator('.tile')).toHaveCount(1);
  await expect(page.locator('.expanded-layer')).toHaveCount(0);
  await expect.poll(async () => (await view(app, '/one')).visible).toBe(true);
  await app.close();
});
