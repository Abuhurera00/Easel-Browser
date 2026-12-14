import { describe, expect, it } from 'vitest';
import { MAX_HISTORY_ENTRIES, sanitizeHistory } from './tab-history';

const entry = (n: number) => ({ url: `https://example.com/${n}`, title: `Page ${n}` });

describe('sanitizeHistory', () => {
  it('keeps a normal list as it is', () => {
    const history = { entries: [entry(1), entry(2), entry(3)], index: 1 };
    expect(sanitizeHistory(history)).toEqual(history);
  });

  it('drops non-web entries and keeps the index on the same page', () => {
    const history = {
      entries: [
        { url: 'about:blank', title: '' },
        entry(1),
        { url: 'file:///etc/passwd', title: '' },
        entry(2),
      ],
      index: 3,
    };
    expect(sanitizeHistory(history)).toEqual({ entries: [entry(1), entry(2)], index: 1 });
  });

  it('caps long lists around the current entry', () => {
    const entries = Array.from({ length: 120 }, (_, n) => entry(n));
    const result = sanitizeHistory({ entries, index: 100 });
    expect(result?.entries).toHaveLength(MAX_HISTORY_ENTRIES);
    expect(result?.entries[result.index]).toEqual(entry(100));
  });

  it('rejects garbage', () => {
    expect(sanitizeHistory(null)).toBeUndefined();
    expect(sanitizeHistory({ entries: 'x', index: 0 })).toBeUndefined();
    expect(
      sanitizeHistory({ entries: [{ url: 'javascript:alert(1)' }], index: 0 }),
    ).toBeUndefined();
  });
});
