/**
 * Pure integer-DBU geometry primitives and Manhattan transforms.
 * 1 DBU = 1 nm. Zero DOM or React dependencies.
 */

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Axis-aligned rectangle with normalized coordinates: x1 <= x2, y1 <= y2. */
export interface Rect {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

/** Orthogonal (Manhattan) simple polygon represented by ordered vertices (no closing duplicate). */
export interface ManhattanPolygon {
  readonly points: readonly Point[];
}

export type Rotation = 0 | 90 | 180 | 270;

/**
 * Geometric transform applied in order:
 * 1. Optional mirror across X axis (y -> -y)
 * 2. Counter-clockwise rotation by 0, 90, 180, or 270 degrees
 * 3. Translation by (dx, dy) in integer DBU
 */
export interface Transform {
  readonly dx: number;
  readonly dy: number;
  readonly rotation: Rotation;
  readonly mirrorX: boolean;
}

export const IDENTITY_TRANSFORM: Transform = {
  dx: 0,
  dy: 0,
  rotation: 0,
  mirrorX: false,
};

export function assertInt(value: number, label = 'coordinate'): number {
  if (!Number.isInteger(value) || !Number.isFinite(value)) {
    throw new Error(`Expected integer DBU for ${label}, got ${value}`);
  }
  return value;
}

export function point(x: number, y: number): Point {
  return { x: assertInt(x, 'x'), y: assertInt(y, 'y') };
}

export function eqPoint(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y;
}

export function makeRect(x1: number, y1: number, x2: number, y2: number): Rect {
  const ix1 = assertInt(x1, 'x1');
  const iy1 = assertInt(y1, 'y1');
  const ix2 = assertInt(x2, 'x2');
  const iy2 = assertInt(y2, 'y2');
  return {
    x1: Math.min(ix1, ix2),
    y1: Math.min(iy1, iy2),
    x2: Math.max(ix1, ix2),
    y2: Math.max(iy1, iy2),
  };
}

export function rectWidth(r: Rect): number {
  return r.x2 - r.x1;
}

export function rectHeight(r: Rect): number {
  return r.y2 - r.y1;
}

export function rectArea(r: Rect): number {
  return (r.x2 - r.x1) * (r.y2 - r.y1);
}

export function rectCenter(r: Rect): Point {
  return {
    x: Math.round((r.x1 + r.x2) / 2),
    y: Math.round((r.y1 + r.y2) / 2),
  };
}

export function rectContainsPoint(r: Rect, p: Point): boolean {
  return p.x >= r.x1 && p.x <= r.x2 && p.y >= r.y1 && p.y <= r.y2;
}

export function rectIntersects(a: Rect, b: Rect, inclusive = true): boolean {
  if (inclusive) {
    return a.x1 <= b.x2 && a.x2 >= b.x1 && a.y1 <= b.y2 && a.y2 >= b.y1;
  }
  return a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;
}

export function rectContainsRect(outer: Rect, inner: Rect): boolean {
  return (
    inner.x1 >= outer.x1 && inner.x2 <= outer.x2 && inner.y1 >= outer.y1 && inner.y2 <= outer.y2
  );
}

export function rectUnion(a: Rect, b: Rect): Rect {
  return {
    x1: Math.min(a.x1, b.x1),
    y1: Math.min(a.y1, b.y1),
    x2: Math.max(a.x2, b.x2),
    y2: Math.max(a.y2, b.y2),
  };
}

export function boundingBoxOfRects(rects: readonly Rect[]): Rect | null {
  if (rects.length === 0) return null;
  let acc = rects[0];
  if (!acc) return null;
  for (let i = 1; i < rects.length; i++) {
    const r = rects[i];
    if (r) {
      acc = rectUnion(acc, r);
    }
  }
  return acc;
}

export function isManhattanPolygon(points: readonly Point[]): boolean {
  if (points.length < 4 || points.length % 2 !== 0) return false;
  for (let i = 0; i < points.length; i++) {
    const curr = points[i];
    const next = points[(i + 1) % points.length];
    if (!curr || !next) return false;
    if (!Number.isInteger(curr.x) || !Number.isInteger(curr.y)) return false;
    const dx = next.x - curr.x;
    const dy = next.y - curr.y;
    if ((dx === 0 && dy === 0) || (dx !== 0 && dy !== 0)) {
      return false;
    }
  }
  return true;
}

export function makeManhattanPolygon(points: readonly Point[]): ManhattanPolygon {
  const checked = points.map((p, idx) => ({
    x: assertInt(p.x, `points[${idx}].x`),
    y: assertInt(p.y, `points[${idx}].y`),
  }));
  if (!isManhattanPolygon(checked)) {
    throw new Error(
      'Polygon must have at least 4 integer vertices with strictly orthogonal non-zero edges',
    );
  }
  return { points: checked };
}

export function rectToPolygon(r: Rect): ManhattanPolygon {
  return {
    points: [
      { x: r.x1, y: r.y1 },
      { x: r.x2, y: r.y1 },
      { x: r.x2, y: r.y2 },
      { x: r.x1, y: r.y2 },
    ],
  };
}

export function polygonBoundingBox(poly: ManhattanPolygon): Rect {
  const first = poly.points[0];
  if (!first) {
    throw new Error('Cannot compute bounding box of empty polygon');
  }
  let x1 = first.x;
  let y1 = first.y;
  let x2 = first.x;
  let y2 = first.y;
  for (let i = 1; i < poly.points.length; i++) {
    const p = poly.points[i];
    if (!p) continue;
    if (p.x < x1) x1 = p.x;
    if (p.y < y1) y1 = p.y;
    if (p.x > x2) x2 = p.x;
    if (p.y > y2) y2 = p.y;
  }
  return { x1, y1, x2, y2 };
}

/** Shoelace area (always non-negative) in DBU^2. */
export function polygonArea(poly: ManhattanPolygon): number {
  let sum = 0;
  const pts = poly.points;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    if (a && b) {
      sum += a.x * b.y - b.x * a.y;
    }
  }
  return Math.abs(sum) / 2;
}

/** Checks if a point lies inside or on the boundary of a Manhattan polygon. */
export function polygonContainsPoint(poly: ManhattanPolygon, p: Point): boolean {
  const pts = poly.points;
  let inside = false;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    if (!a || !b) continue;
    // Boundary check for axis-aligned segment
    if (a.x === b.x && p.x === a.x && p.y >= Math.min(a.y, b.y) && p.y <= Math.max(a.y, b.y)) {
      return true;
    }
    if (a.y === b.y && p.y === a.y && p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x)) {
      return true;
    }
    // Ray casting to +X for vertical edges
    if (a.x === b.x && a.x > p.x) {
      const yMin = Math.min(a.y, b.y);
      const yMax = Math.max(a.y, b.y);
      if (p.y >= yMin && p.y < yMax) {
        inside = !inside;
      }
    }
  }
  return inside;
}

export function makeTransform(dx = 0, dy = 0, rotation: Rotation = 0, mirrorX = false): Transform {
  return {
    dx: assertInt(dx, 'dx'),
    dy: assertInt(dy, 'dy'),
    rotation,
    mirrorX,
  };
}

function rotatePoint(p: Point, rotation: Rotation): Point {
  switch (rotation) {
    case 0:
      return p;
    case 90:
      return { x: -p.y, y: p.x };
    case 180:
      return { x: -p.x, y: -p.y };
    case 270:
      return { x: p.y, y: -p.x };
  }
}

export function applyTransformToPoint(t: Transform, p: Point): Point {
  const mirrored: Point = t.mirrorX ? { x: p.x, y: -p.y } : p;
  const rotated = rotatePoint(mirrored, t.rotation);
  return {
    x: rotated.x + t.dx,
    y: rotated.y + t.dy,
  };
}

export function applyTransformToRect(t: Transform, r: Rect): Rect {
  const p1 = applyTransformToPoint(t, { x: r.x1, y: r.y1 });
  const p2 = applyTransformToPoint(t, { x: r.x2, y: r.y2 });
  return makeRect(p1.x, p1.y, p2.x, p2.y);
}

export function applyTransformToPolygon(t: Transform, poly: ManhattanPolygon): ManhattanPolygon {
  const mapped = poly.points.map((p) => applyTransformToPoint(t, p));
  return { points: t.mirrorX ? [...mapped].reverse() : mapped };
}

function normalizeRotation(deg: number): Rotation {
  const mod = ((deg % 360) + 360) % 360;
  if (mod === 0 || mod === 90 || mod === 180 || mod === 270) {
    return mod;
  }
  throw new Error(`Invalid rotation angle: ${deg}`);
}

/**
 * Returns transform C such that apply(C, p) === apply(outer, apply(inner, p)).
 */
export function composeTransforms(outer: Transform, inner: Transform): Transform {
  const translated = applyTransformToPoint(outer, { x: inner.dx, y: inner.dy });
  const rotation = outer.mirrorX
    ? normalizeRotation(outer.rotation - inner.rotation)
    : normalizeRotation(outer.rotation + inner.rotation);
  const mirrorX = outer.mirrorX ? !inner.mirrorX : inner.mirrorX;
  return {
    dx: translated.x,
    dy: translated.y,
    rotation,
    mirrorX,
  };
}

/** Returns inverse transform such that composeTransforms(inv, t) === IDENTITY_TRANSFORM. */
export function invertTransform(t: Transform): Transform {
  const invRotation = t.mirrorX ? t.rotation : normalizeRotation(360 - t.rotation);
  const invMirror = t.mirrorX;
  const linearOnly: Transform = { dx: 0, dy: 0, rotation: invRotation, mirrorX: invMirror };
  const negTranslation = applyTransformToPoint(linearOnly, { x: -t.dx, y: -t.dy });
  return {
    dx: negTranslation.x,
    dy: negTranslation.y,
    rotation: invRotation,
    mirrorX: invMirror,
  };
}
