/** App-level keyboard shortcuts. Shared so pages and the shell UI behave the same. */
export type ShortcutAction =
  | 'palette'
  | 'newTile'
  | 'closeTile'
  | 'find'
  | 'focusAddress'
  | 'reload'
  | 'back'
  | 'forward'
  | 'devtools'
  | 'zoomIn'
  | 'zoomOut'
  | 'zoomReset'
  | 'zoomFit'
  /** Ctrl+1 ... Ctrl+9: switch to that space. */
  | `space${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}`;

/** The parts of a key event we look at (fits both DOM KeyboardEvent and Electron Input). */
export interface KeyInput {
  key: string;
  ctrl: boolean;
  meta: boolean;
  alt: boolean;
  shift: boolean;
}

/** Shortcuts that should still work while a page has keyboard focus. */
export function matchShortcut(input: KeyInput, platform: string): ShortcutAction | null {
  const mod = platform === 'darwin' ? input.meta : input.ctrl;
  const key = input.key.length === 1 ? input.key.toLowerCase() : input.key;

  if (key === 'F12') return 'devtools';
  if (key === 'F5') return 'reload';
  if (input.alt && !mod && key === 'ArrowLeft') return 'back';
  if (input.alt && !mod && key === 'ArrowRight') return 'forward';
  if (!mod || input.alt) return null;

  if (input.shift) {
    if (key === 'i') return 'devtools';
    if (key === '!' || key === '1') return 'zoomFit';
    return null;
  }
  switch (key) {
    case 'k':
      return 'palette';
    case 't':
      return 'newTile';
    case 'w':
      return 'closeTile';
    case 'f':
      return 'find';
    case 'l':
      return 'focusAddress';
    case 'r':
      return 'reload';
    case '[':
      return 'back';
    case ']':
      return 'forward';
    case '=':
    case '+':
      return 'zoomIn';
    case '-':
      return 'zoomOut';
    case '0':
      return 'zoomReset';
    default:
      if (/^[1-9]$/.test(key)) return `space${Number(key) as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}`;
      return null;
  }
}
