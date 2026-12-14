import { describe, expect, it } from 'vitest';
import { matchShortcut, type KeyInput } from './shortcuts';

const key = (k: string, mods: Partial<KeyInput> = {}): KeyInput => ({
  key: k,
  ctrl: false,
  meta: false,
  alt: false,
  shift: false,
  ...mods,
});

describe('matchShortcut', () => {
  it('maps Ctrl shortcuts on Windows and Linux', () => {
    expect(matchShortcut(key('k', { ctrl: true }), 'win32')).toBe('palette');
    expect(matchShortcut(key('T', { ctrl: true }), 'linux')).toBe('newTile');
    expect(matchShortcut(key('w', { ctrl: true }), 'win32')).toBe('closeTile');
    expect(matchShortcut(key('f', { ctrl: true }), 'win32')).toBe('find');
    expect(matchShortcut(key('l', { ctrl: true }), 'win32')).toBe('focusAddress');
    expect(matchShortcut(key('-', { ctrl: true }), 'win32')).toBe('zoomOut');
    expect(matchShortcut(key('0', { ctrl: true }), 'win32')).toBe('zoomReset');
  });

  it('uses Cmd on macOS and ignores Ctrl there', () => {
    expect(matchShortcut(key('k', { meta: true }), 'darwin')).toBe('palette');
    expect(matchShortcut(key('k', { ctrl: true }), 'darwin')).toBeNull();
    expect(matchShortcut(key('k', { meta: true }), 'win32')).toBeNull();
  });

  it('maps function keys and Alt+arrows without a modifier', () => {
    expect(matchShortcut(key('F12'), 'win32')).toBe('devtools');
    expect(matchShortcut(key('F5'), 'win32')).toBe('reload');
    expect(matchShortcut(key('ArrowLeft', { alt: true }), 'win32')).toBe('back');
    expect(matchShortcut(key('ArrowRight', { alt: true }), 'win32')).toBe('forward');
  });

  it('handles shifted shortcuts', () => {
    expect(matchShortcut(key('I', { ctrl: true, shift: true }), 'win32')).toBe('devtools');
    expect(matchShortcut(key('!', { ctrl: true, shift: true }), 'win32')).toBe('zoomFit');
  });

  it('maps Ctrl+1..9 to spaces', () => {
    expect(matchShortcut(key('1', { ctrl: true }), 'win32')).toBe('space1');
    expect(matchShortcut(key('9', { meta: true }), 'darwin')).toBe('space9');
    expect(matchShortcut(key('1'), 'win32')).toBeNull();
  });

  it('leaves ordinary typing alone', () => {
    expect(matchShortcut(key('k'), 'win32')).toBeNull();
    expect(matchShortcut(key('a', { ctrl: true }), 'win32')).toBeNull();
    expect(matchShortcut(key('c', { ctrl: true }), 'win32')).toBeNull();
    expect(matchShortcut(key('v', { ctrl: true }), 'win32')).toBeNull();
    expect(matchShortcut(key('k', { ctrl: true, alt: true }), 'win32')).toBeNull();
  });
});
