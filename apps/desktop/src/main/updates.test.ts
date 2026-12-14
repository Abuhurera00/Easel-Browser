import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ app: {}, shell: {} }));
vi.mock('electron-updater', () => ({ autoUpdater: {} }));

const { updateMode } = await import('./updates');

describe('updateMode', () => {
  it('is off in development, tests and smoke runs', () => {
    expect(updateMode('win32', {}, false)).toBe('off');
    expect(updateMode('win32', { EASEL_DISABLE_UPDATES: '1' }, true)).toBe('off');
    expect(updateMode('win32', { EASEL_SMOKE_TEST: '1' }, true)).toBe('off');
  });

  it('installs on Windows and AppImage, only notifies on macOS', () => {
    expect(updateMode('win32', {}, true)).toBe('install');
    expect(updateMode('linux', { APPIMAGE: '/tmp/Easel.AppImage' }, true)).toBe('install');
    expect(updateMode('linux', {}, true)).toBe('off');
    expect(updateMode('darwin', {}, true)).toBe('notify');
  });
});
