import { describe, expect, it } from 'vitest';
import { isAllowedTileUrl, normalizeAddress } from './url';

const search = (q: string) => `https://duckduckgo.com/?q=${encodeURIComponent(q)}`;

describe('normalizeAddress', () => {
  it('returns null for empty input', () => {
    expect(normalizeAddress('   ')).toBeNull();
  });

  it('keeps full http(s) URLs', () => {
    expect(normalizeAddress('https://example.com/a?b=1')).toBe('https://example.com/a?b=1');
    expect(normalizeAddress('HTTP://Example.com')).toBe('http://example.com/');
  });

  it('adds https to bare hosts', () => {
    expect(normalizeAddress('example.com')).toBe('https://example.com/');
    expect(normalizeAddress('en.wikipedia.org/wiki/Easel')).toBe(
      'https://en.wikipedia.org/wiki/Easel',
    );
  });

  it('uses http for local addresses', () => {
    expect(normalizeAddress('localhost:5173')).toBe('http://localhost:5173/');
    expect(normalizeAddress('127.0.0.1:8080/x')).toBe('http://127.0.0.1:8080/x');
  });

  it('searches for everything else', () => {
    expect(normalizeAddress('how to paint')).toBe(search('how to paint'));
    expect(normalizeAddress('easel')).toBe(search('easel'));
    expect(normalizeAddress('javascript:alert(1)')).toBe(search('javascript:alert(1)'));
    expect(normalizeAddress('file:///C:/secret.txt')).toBe(search('file:///C:/secret.txt'));
  });
});

describe('isAllowedTileUrl', () => {
  it('allows only web URLs', () => {
    expect(isAllowedTileUrl('https://example.com')).toBe(true);
    expect(isAllowedTileUrl('http://localhost:3000')).toBe(true);
    expect(isAllowedTileUrl('about:blank')).toBe(true);
    expect(isAllowedTileUrl('file:///C:/x')).toBe(false);
    expect(isAllowedTileUrl('javascript:alert(1)')).toBe(false);
    expect(isAllowedTileUrl('data:text/html,hi')).toBe(false);
    expect(isAllowedTileUrl('not a url')).toBe(false);
  });
});
