import { dialog, Menu, nativeTheme, type BrowserWindow } from 'electron';
import {
  cleanSpaceName,
  DEFAULT_BOARD_ID,
  isSafeTileId,
  isSpaceIcon,
  SPACE_COLORS,
  SPACE_ICONS,
  type SpaceColor,
  type SpaceInfo,
} from '../shared/board';
import type { SpaceMenuChoice, ThemeSetting } from '../shared/ipc';
import type { SnapshotFiles } from './snapshots';
import type { Store } from './store';

const ACTIVE_SPACE_SETTING = 'activeSpace';
const THEME_SETTING = 'theme';

const COLOR_LABELS: Record<SpaceColor, string> = {
  cobalt: 'Blue',
  green: 'Green',
  amber: 'Amber',
  red: 'Red',
  teal: 'Teal',
  slate: 'Grey',
};

/** Window background for each theme, so there is no flash of the wrong colour on resize. */
const BACKGROUND = { light: '#f3f3f1', dark: '#101012' };

/** Height of the shell's title bar; the window buttons are drawn over its right end. */
export const TITLE_BAR_HEIGHT = 40;

/** Native window buttons: drawn straight on the canvas (transparent), in ink for the theme. */
const TITLE_BAR = {
  light: { color: '#00000000', symbolColor: '#1c1c1e' },
  dark: { color: '#00000000', symbolColor: '#f2f2f4' },
};

/** Window-button overlay options for the current theme (Windows and Linux). */
export function titleBarOverlay(): Electron.TitleBarOverlayOptions {
  return {
    ...(nativeTheme.shouldUseDarkColors ? TITLE_BAR.dark : TITLE_BAR.light),
    height: TITLE_BAR_HEIGHT,
  };
}

/** Keep the window's background and button colours in line with the theme. */
export function paintWindowChrome(window: BrowserWindow): void {
  if (window.isDestroyed()) return;
  window.setBackgroundColor(nativeTheme.shouldUseDarkColors ? BACKGROUND.dark : BACKGROUND.light);
  if (process.platform !== 'darwin') window.setTitleBarOverlay(titleBarOverlay());
}

export function isThemeSetting(value: unknown): value is ThemeSetting {
  return value === 'system' || value === 'light' || value === 'dark';
}

/** Spaces (boards) and the colour theme: the parts of the app the user organises. */
export class Spaces {
  constructor(
    private readonly store: Store,
    private readonly snapshots: SnapshotFiles,
  ) {}

  list(): { spaces: SpaceInfo[]; activeId: string } {
    const spaces = this.store.listSpaces();
    const saved = this.store.getSetting<string>(ACTIVE_SPACE_SETTING);
    const activeId = spaces.some((space) => space.id === saved) ? saved! : DEFAULT_BOARD_ID;
    return { spaces, activeId };
  }

  exists(id: unknown): id is string {
    return isSafeTileId(id) && this.store.listSpaces().some((space) => space.id === id);
  }

  create(): SpaceInfo {
    const spaces = this.store.listSpaces();
    const used = new Set(spaces.map((space) => space.name));
    let n = spaces.length + 1;
    while (used.has(`Space ${n}`)) n += 1;
    const color = SPACE_COLORS[spaces.length % SPACE_COLORS.length] ?? 'cobalt';
    const taken = new Set(spaces.map((space) => space.icon));
    const icon =
      SPACE_ICONS.find((candidate) => !taken.has(candidate)) ??
      SPACE_ICONS[spaces.length % SPACE_ICONS.length] ??
      '🏠';
    return this.store.createSpace(`Space ${n}`, color, icon);
  }

  rename(id: unknown, name: unknown): void {
    const clean = cleanSpaceName(name);
    if (this.exists(id) && clean) this.store.renameSpace(id, clean);
  }

  recolor(id: unknown, color: unknown): void {
    if (this.exists(id) && (SPACE_COLORS as readonly unknown[]).includes(color)) {
      this.store.recolorSpace(id, color as SpaceColor);
    }
  }

  setIcon(id: unknown, icon: unknown): void {
    if (this.exists(id) && isSpaceIcon(icon)) this.store.setSpaceIcon(id, icon);
  }

  setActive(id: unknown): void {
    if (this.exists(id)) this.store.setSetting(ACTIVE_SPACE_SETTING, id);
  }

  /** Delete a space and its tiles. The active space and the last space cannot be deleted. */
  remove(id: unknown): boolean {
    const { spaces, activeId } = this.list();
    if (!this.exists(id) || id === activeId || spaces.length <= 1) return false;
    for (const tileId of this.store.deleteSpace(id)) this.snapshots.remove(tileId);
    return true;
  }

  /** Native menu for a space (it is drawn above page views, unlike HTML). */
  menu(window: BrowserWindow, id: unknown): Promise<SpaceMenuChoice | null> {
    const { spaces } = this.list();
    const space = spaces.find((candidate) => candidate.id === id);
    if (!space) return Promise.resolve(null);

    return new Promise((resolve) => {
      let choice: SpaceMenuChoice | null = null;
      const menu = Menu.buildFromTemplate([
        { label: 'Rename…', click: () => (choice = 'rename') },
        {
          label: 'Icon',
          submenu: SPACE_ICONS.map((icon) => ({
            label: icon,
            type: 'radio' as const,
            checked: space.icon === icon,
            click: () => (choice = { icon }),
          })),
        },
        {
          label: 'Colour',
          submenu: SPACE_COLORS.map((color) => ({
            label: COLOR_LABELS[color],
            type: 'radio' as const,
            checked: space.color === color,
            click: () => (choice = { color }),
          })),
        },
        { type: 'separator' },
        {
          label: 'Delete space…',
          enabled: spaces.length > 1,
          click: () => (choice = 'delete'),
        },
      ]);
      menu.popup({
        window,
        callback: () => {
          if (choice !== 'delete') {
            resolve(choice);
            return;
          }
          const count = this.store.tileCount(space.id);
          void dialog
            .showMessageBox(window, {
              type: 'warning',
              buttons: ['Delete', 'Cancel'],
              defaultId: 1,
              cancelId: 1,
              message: `Delete the space “${space.name}”?`,
              detail:
                count > 0
                  ? `Its ${count} ${count === 1 ? 'tile' : 'tiles'} will be closed. This cannot be undone.`
                  : 'This cannot be undone.',
            })
            .then(({ response }) => resolve(response === 0 ? 'delete' : null));
        },
      });
    });
  }

  theme(): ThemeSetting {
    const saved = this.store.getSetting<string>(THEME_SETTING);
    return isThemeSetting(saved) ? saved : 'system';
  }

  /** Apply a theme to the app and to web pages (prefers-color-scheme follows it). */
  applyTheme(window: BrowserWindow | null, theme: ThemeSetting = this.theme()): void {
    nativeTheme.themeSource = theme;
    this.store.setSetting(THEME_SETTING, theme);
    if (window) paintWindowChrome(window);
  }

  background(): string {
    return nativeTheme.shouldUseDarkColors ? BACKGROUND.dark : BACKGROUND.light;
  }
}
