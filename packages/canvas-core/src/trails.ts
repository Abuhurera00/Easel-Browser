import type { Point, Rect } from './geometry';

export interface TrailCurve {
  from: Point;
  to: Point;
  control1: Point;
  control2: Point;
}

/**
 * A smooth curve from a parent tile to a tile opened from it: out of the parent's right edge,
 * into the child's left edge (or the reverse when the child sits to the left).
 */
export function trailCurve(parent: Rect, child: Rect): TrailCurve {
  const childIsRight = child.x >= parent.x + parent.width / 2;
  const from = {
    x: childIsRight ? parent.x + parent.width : parent.x,
    y: parent.y + Math.min(parent.height / 2, 120),
  };
  const to = {
    x: childIsRight ? child.x : child.x + child.width,
    y: child.y + Math.min(child.height / 2, 120),
  };
  const pull = Math.max(40, Math.abs(to.x - from.x) / 2) * (childIsRight ? 1 : -1);
  return {
    from,
    to,
    control1: { x: from.x + pull, y: from.y },
    control2: { x: to.x - pull, y: to.y },
  };
}

export function trailPathData(curve: TrailCurve): string {
  const { from, control1, control2, to } = curve;
  return `M ${from.x} ${from.y} C ${control1.x} ${control1.y}, ${control2.x} ${control2.y}, ${to.x} ${to.y}`;
}

/**
 * Arrowhead at the child end of a trail, as a closed path. `size` is in canvas units, so pass
 * the on-screen size divided by the zoom to keep the arrow the same size on screen.
 */
export function trailArrowPath(curve: TrailCurve, size: number): string {
  const { to, control2 } = curve;
  let dx = to.x - control2.x;
  let dy = to.y - control2.y;
  const length = Math.hypot(dx, dy) || 1;
  dx /= length;
  dy /= length;
  // Base of the arrow, then two corners either side of it.
  const bx = to.x - dx * size;
  const by = to.y - dy * size;
  const half = size * 0.55;
  const left = { x: bx - dy * half, y: by + dx * half };
  const right = { x: bx + dy * half, y: by - dx * half };
  return `M ${to.x} ${to.y} L ${left.x} ${left.y} L ${right.x} ${right.y} Z`;
}
