import { describe, expect, it } from 'vitest';
import { trailCurve, trailPathData } from './trails';

const parent = { x: 0, y: 0, width: 400, height: 300 };

describe('trailCurve', () => {
  it('leaves the right edge and enters the left edge of a child on the right', () => {
    const curve = trailCurve(parent, { x: 500, y: 400, width: 400, height: 300 });
    expect(curve.from).toEqual({ x: 400, y: 120 });
    expect(curve.to).toEqual({ x: 500, y: 520 });
    expect(curve.control1.x).toBeGreaterThan(curve.from.x);
    expect(curve.control2.x).toBeLessThan(curve.to.x);
  });

  it('flips for a child on the left', () => {
    const curve = trailCurve(parent, { x: -600, y: 0, width: 400, height: 300 });
    expect(curve.from.x).toBe(0);
    expect(curve.to.x).toBe(-200);
  });

  it('formats SVG path data', () => {
    const d = trailPathData(trailCurve(parent, { x: 500, y: 0, width: 400, height: 300 }));
    expect(d.startsWith('M 400 120 C')).toBe(true);
  });
});
