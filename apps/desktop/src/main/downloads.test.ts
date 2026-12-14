import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { safeFilename, uniquePath } from './downloads';

describe('safeFilename', () => {
  it('keeps ordinary names', () => {
    expect(safeFilename('report 2026.pdf')).toBe('report 2026.pdf');
  });

  it('strips directories and reserved characters', () => {
    expect(safeFilename('../../etc/passwd')).toBe('passwd');
    expect(safeFilename('..\\..\\Windows\\evil.exe')).toBe('evil.exe');
    expect(safeFilename('a<b>c:d"e|f?g*h.txt')).toBe('a_b_c_d_e_f_g_h.txt');
    expect(safeFilename(' .hidden. ')).toBe('hidden');
  });

  it('avoids reserved Windows device names and empty names', () => {
    expect(safeFilename('CON')).toBe('download-CON');
    expect(safeFilename('nul.txt')).toBe('download-nul.txt');
    expect(safeFilename('...')).toBe('download');
  });
});

describe('uniquePath', () => {
  it('adds a counter until the name is free', () => {
    const taken = new Set([join('/d', 'a.txt'), join('/d', 'a (1).txt')]);
    expect(uniquePath('/d', 'a.txt', (p) => taken.has(p))).toBe(join('/d', 'a (2).txt'));
    expect(uniquePath('/d', 'b.txt', (p) => taken.has(p))).toBe(join('/d', 'b.txt'));
  });
});
