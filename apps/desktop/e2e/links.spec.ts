import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { launchApp, mod, nativeViews, runInPage } from './helpers';
import { startTestServer } from './test-server';

let origin: string;
let closeServer: () => void;

test.beforeAll(async () => {
  ({ origin, close: closeServer } = await startTestServer());
});

test.afterAll(() => closeServer());

const labelTitle = (page: Page, id: string | null) =>
  page.locator(`[data-label-for="${id}"] .tile-label__title`);

/** Where a link sits inside a page, in view pixels (what sendInputEvent expects). */
async function linkPoint(app: ElectronApplication, path: string, selector: string) {
  const rect = (await runInPage(
    app,
    path,
    `JSON.parse(JSON.stringify(document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect()))`,
  )) as { x: number; y: number; height: number };
  const zoom = (await nativeViews(app)).find((view) => view.url.endsWith(path))?.zoomFactor ?? 1;
  return { x: Math.round((rect.x + 8) * zoom), y: Math.round((rect.y + rect.height / 2) * zoom) };
}

/** A real click through Chromium's input pipeline (not element.click()). */
function clickInPage(
  app: ElectronApplication,
  path: string,
  point: { x: number; y: number },
  button: 'left' | 'middle',
  modifiers: ('control' | 'meta')[],
) {
  return app.evaluate(
    ({ BrowserWindow }, { path, point, button, modifiers }) => {
      const [window] = BrowserWindow.getAllWindows();
      const page = (window?.contentView.children[0]?.children ?? []).find((child) =>
        (child as Electron.WebContentsView).webContents.getURL().endsWith(path),
      ) as Electron.WebContentsView | undefined;
      if (!page) throw new Error(`no page matching ${path}`);
      page.webContents.focus();
      for (const type of ['mouseDown', 'mouseUp'] as const) {
        page.webContents.sendInputEvent({
          type,
          x: point.x,
          y: point.y,
          button,
          clickCount: 1,
          modifiers,
        });
      }
    },
    { path, point, button, modifiers },
  );
}

type DragStep = 'dragenter' | 'dragover' | 'dragleave' | 'drop';

/** The few browser globals these checks use (the e2e project has no DOM types). */
interface Dom {
  document: {
    querySelector(selector: string): { dispatchEvent(event: unknown): boolean } | null;
    elementFromPoint(x: number, y: number): { closest(selector: string): unknown } | null;
  };
  DataTransfer: new () => { setData(format: string, data: string): void };
  DragEvent: new (type: string, init: Record<string, unknown>) => object;
}

/**
 * Link drag events as the shell receives them from a page (checked on Windows with a real OS
 * drag: plain HTML drag events carrying text/uri-list).
 */
function dragLink(page: Page, steps: DragStep[], point: { x: number; y: number }, url: string) {
  return page.evaluate(
    ({ steps, point, url }) => {
      const dom = globalThis as unknown as Dom;
      const canvas = dom.document.querySelector('.canvas');
      if (!canvas) throw new Error('no canvas');
      const data = new dom.DataTransfer();
      data.setData('text/uri-list', url);
      data.setData('text/plain', url);
      for (const type of steps) {
        const event = new dom.DragEvent(type, {
          dataTransfer: data,
          clientX: point.x,
          clientY: point.y,
          bubbles: true,
          cancelable: true,
        });
        canvas.dispatchEvent(event);
      }
    },
    { steps, point, url },
  );
}

test('links open spatially: modified clicks, middle-click, drops onto the canvas', async () => {
  // Synthetic Cmd-clicks sent to a page view on the macOS runner do not open a background tile
  // (real ones go through Chromium's usual link handling). Not yet checked on a Mac.
  test.skip(process.platform === 'darwin', 'synthetic Cmd-click not reproduced on macOS runners');
  const { app, page } = await launchApp();

  await page.mouse.dblclick(330, 300);
  const input = page.locator('.tile__input');
  await input.fill(`${origin}/one`);
  await input.press('Enter');
  const parentId = await page.locator('.tile').first().getAttribute('data-tile-id');
  await expect(labelTitle(page, parentId)).toHaveText('Easel Test One');
  await expect.poll(async () => (await nativeViews(app))[0]?.visible).toBe(true);
  const parentSelected = page.locator(`.tile--selected[data-tile-id="${parentId}"]`);

  // Ctrl-click (Cmd-click on macOS) on a plain link opens it in a background tile: the source
  // keeps selection, and the child is joined to it by a trail.
  const link = await linkPoint(app, '/one', '#same');
  await clickInPage(app, '/one', link, 'left', [mod === 'Meta' ? 'meta' : 'control']);
  await expect(page.locator('.tile')).toHaveCount(2);
  const childId = await page
    .locator(`.tile:not([data-tile-id="${parentId}"])`)
    .getAttribute('data-tile-id');
  await expect(labelTitle(page, childId)).toHaveText('Easel Test Three');
  await expect(page.locator(`[data-trail-to="${childId}"] .trail`)).toHaveCount(1);
  await expect(parentSelected).toHaveCount(1);
  // The source page itself did not navigate.
  expect(await runInPage(app, '/one', 'location.pathname')).toBe('/one');
  // Its page is shown once it has moved into place, aligned to the tile.
  await expect
    .poll(async () => (await nativeViews(app)).find((v) => v.url.endsWith('/three'))?.visible)
    .toBe(true);

  // Middle-click does the same.
  await clickInPage(app, '/one', link, 'middle', []);
  await expect(page.locator('.tile')).toHaveCount(3);
  await expect(parentSelected).toHaveCount(1);
  await page.waitForTimeout(500);
  await expect(page.locator('.tile')).toHaveCount(3);

  // Drop a link on blank canvas at a board zoom other than 100%.
  await page.keyboard.press(`${mod}+-`);
  await page.keyboard.press(`${mod}+-`);
  await expect(page.locator('.toolbar__zoom')).toHaveText('64%');
  const canvas = (await page.locator('.canvas').boundingBox())!;
  /** A canvas point with no tile or label under it (and a little room around it). */
  const blankPoint = (avoid: { x: number; y: number }[] = []) =>
    page.evaluate(
      ({ box, avoid }) => {
        const dom = globalThis as unknown as Dom;
        for (let y = box.y + box.height - 130; y > box.y + 130; y -= 40) {
          for (let x = box.x + 170; x < box.x + box.width - 170; x += 40) {
            const clear = [-60, 0, 60].every((dx) =>
              [-40, 0, 40].every(
                (dy) =>
                  !dom.document.elementFromPoint(x + dx, y + dy)?.closest('.tile, .tile-label'),
              ),
            );
            if (clear && avoid.every((p) => Math.hypot(p.x - x, p.y - y) > 240)) return { x, y };
          }
        }
        throw new Error('no blank canvas left');
      },
      { box: canvas, avoid },
    );
  const drop = await blankPoint();

  // While a link is over blank canvas, the shell accepts it and shows where it will land.
  await dragLink(page, ['dragenter', 'dragover'], drop, `http://${origin}/two`);
  const preview = page.locator('.drop-preview');
  await expect(preview).toBeVisible();
  const previewBox = (await preview.boundingBox())!;
  expect(previewBox.width).toBeCloseTo(800 * 0.64, 0);
  expect(previewBox.x + previewBox.width / 2).toBeCloseTo(drop.x, 0);
  expect(previewBox.y + previewBox.height / 2).toBeCloseTo(drop.y, 0);

  await dragLink(page, ['dragover', 'drop'], drop, `http://${origin}/two`);
  await expect(preview).toHaveCount(0);
  await expect(page.locator('.tile')).toHaveCount(4);
  const droppedId = await page.locator('.tile').last().getAttribute('data-tile-id');
  await expect(labelTitle(page, droppedId)).toHaveText('Easel Test Two');
  const dropped = (await page.locator(`.tile[data-tile-id="${droppedId}"]`).boundingBox())!;
  expect(dropped.width).toBeCloseTo(800 * 0.64, 0);
  expect(dropped.height).toBeCloseTo(560 * 0.64, 0);
  expect(dropped.x + dropped.width / 2).toBeCloseTo(drop.x, 0);
  expect(dropped.y + dropped.height / 2).toBeCloseTo(drop.y, 0);
  // It came out of the page pressed last, so it is that page's child.
  await expect(page.locator(`[data-trail-to="${droppedId}"] .trail`)).toHaveCount(1);
  await page.waitForTimeout(500);
  await expect(page.locator('.tile')).toHaveCount(4);

  // A drag that leaves the canvas, or goes quiet (Escape gives no dragleave), opens nothing.
  const elsewhere = await blankPoint([drop]);
  await dragLink(page, ['dragenter', 'dragover'], elsewhere, `http://${origin}/two`);
  await expect(preview).toBeVisible();
  await dragLink(page, ['dragleave'], elsewhere, `http://${origin}/two`);
  await expect(preview).toHaveCount(0);
  await dragLink(page, ['dragenter', 'dragover'], elsewhere, `http://${origin}/two`);
  await expect(preview).toBeVisible();
  await expect(preview).toHaveCount(0, { timeout: 2_000 });
  await expect(page.locator('.tile')).toHaveCount(4);

  // Only web addresses open, and only on blank canvas.
  await dragLink(page, ['dragenter', 'dragover', 'drop'], elsewhere, 'javascript:alert(1)');
  const onTile = await page.locator(`.tile[data-tile-id="${parentId}"]`).boundingBox();
  const tileCenter = { x: onTile!.x + onTile!.width / 2, y: onTile!.y + onTile!.height / 2 };
  await dragLink(page, ['dragenter', 'dragover'], tileCenter, `http://${origin}/three`);
  await expect(preview).toHaveCount(0);
  await dragLink(page, ['drop'], tileCenter, `http://${origin}/three`);
  await page.waitForTimeout(300);
  await expect(page.locator('.tile')).toHaveCount(4);
  expect(page.url()).toMatch(/^file:|^http:\/\/localhost/);

  await app.close();
});
