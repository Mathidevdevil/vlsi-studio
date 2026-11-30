import { describe, expect, it } from 'vitest';
import {
  IDENTITY_TRANSFORM,
  applyTransformToPoint,
  applyTransformToPolygon,
  applyTransformToRect,
  composeTransforms,
  invertTransform,
  makeManhattanPolygon,
  makeRect,
  makeTransform,
  point,
  polygonArea,
  polygonBoundingBox,
  polygonContainsPoint,
  rectArea,
  rectContainsPoint,
  rectHeight,
  rectIntersects,
  rectUnion,
  rectWidth,
  type Rotation,
} from '../src/core/geometry';

describe('Geometry & Transforms', () => {
  it('normalizes rects and computes dimensions', () => {
    const r = makeRect(200, 300, 50, 100);
    expect(r).toEqual({ x1: 50, y1: 100, x2: 200, y2: 300 });
    expect(rectWidth(r)).toBe(150);
    expect(rectHeight(r)).toBe(200);
    expect(rectArea(r)).toBe(30000);
    expect(rectContainsPoint(r, point(50, 100))).toBe(true);
    expect(rectContainsPoint(r, point(201, 100))).toBe(false);
  });

  it('rejects non-integer coordinates', () => {
    expect(() => point(10.5, 20)).toThrow(/integer DBU/);
    expect(() => makeRect(0, 0, 10, 10.1)).toThrow(/integer DBU/);
    expect(() => makeTransform(1.2, 0, 0, false)).toThrow(/integer DBU/);
  });

  it('computes rect intersections and unions', () => {
    const a = makeRect(0, 0, 100, 100);
    const b = makeRect(100, 0, 200, 100);
    const c = makeRect(150, 0, 250, 100);
    expect(rectIntersects(a, b, true)).toBe(true);
    expect(rectIntersects(a, b, false)).toBe(false);
    expect(rectIntersects(a, c, true)).toBe(false);
    expect(rectUnion(a, c)).toEqual({ x1: 0, y1: 0, x2: 250, y2: 100 });
  });

  it('validates Manhattan polygons and computes area & point-in-polygon', () => {
    // L-shaped polygon: 200x200 minus 100x100 corner = 30000
    const lShape = makeManhattanPolygon([
      point(0, 0),
      point(200, 0),
      point(200, 100),
      point(100, 100),
      point(100, 200),
      point(0, 200),
    ]);
    expect(polygonArea(lShape)).toBe(30000);
    expect(polygonBoundingBox(lShape)).toEqual({ x1: 0, y1: 0, x2: 200, y2: 200 });
    expect(polygonContainsPoint(lShape, point(50, 150))).toBe(true);
    expect(polygonContainsPoint(lShape, point(150, 150))).toBe(false);
    expect(polygonContainsPoint(lShape, point(100, 100))).toBe(true);

    // Diagonal edge should throw
    expect(() =>
      makeManhattanPolygon([point(0, 0), point(100, 100), point(100, 200), point(0, 200)]),
    ).toThrow(/orthogonal/);
  });

  it('composes and inverts all 8 rotation/mirror combinations accurately', () => {
    const rotations: Rotation[] = [0, 90, 180, 270];
    const mirrors = [false, true];
    const testPt = point(37, -19);

    for (const r1 of rotations) {
      for (const m1 of mirrors) {
        const inner = makeTransform(120, -45, r1, m1);
        const inv = invertTransform(inner);
        expect(composeTransforms(inv, inner)).toEqual(IDENTITY_TRANSFORM);
        expect(applyTransformToPoint(inv, applyTransformToPoint(inner, testPt))).toEqual(testPt);

        for (const r2 of rotations) {
          for (const m2 of mirrors) {
            const outer = makeTransform(-80, 230, r2, m2);
            const composed = composeTransforms(outer, inner);
            const sequential = applyTransformToPoint(outer, applyTransformToPoint(inner, testPt));
            expect(applyTransformToPoint(composed, testPt)).toEqual(sequential);
          }
        }
      }
    }
  });

  it('transforms rects and polygons preserving bounds and area', () => {
    const rect = makeRect(10, 20, 110, 70);
    const t = makeTransform(1000, 2000, 90, true);
    const tr = applyTransformToRect(t, rect);
    expect(rectWidth(tr)).toBe(50);
    expect(rectHeight(tr)).toBe(100);

    const poly = makeManhattanPolygon([
      point(0, 0),
      point(200, 0),
      point(200, 100),
      point(100, 100),
      point(100, 200),
      point(0, 200),
    ]);
    const tp = applyTransformToPolygon(t, poly);
    expect(polygonArea(tp)).toBe(30000);
  });
});
