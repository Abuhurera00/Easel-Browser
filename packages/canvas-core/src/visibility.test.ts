import { describe, expect, it } from 'vitest';
import { coveredIds } from './visibility';

const a = { id: 'a', x: 0, y: 0, width: 100, height: 100 };
const b = { id: 'b', x: 50, y: 50, width: 100, height: 100 };
const c = { id: 'c', x: 500, y: 0, width: 100, height: 100 };

describe('coveredIds', () => {
  it('marks items overlapped by something drawn above them', () => {
    expect([...coveredIds([a, b, c])]).toEqual(['a']);
    expect([...coveredIds([b, a, c])]).toEqual(['b']);
  });

  it('only tests the given region', () => {
    const topHalf = (item: typeof a) => ({ ...item, height: 40 });
    expect(coveredIds([a, b, c], topHalf).size).toBe(0);
  });
});
