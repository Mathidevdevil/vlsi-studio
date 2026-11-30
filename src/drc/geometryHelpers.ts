/**
 * Fast, spatial-index-accelerated Manhattan geometry helpers for DRC.
 * Zero DOM or React dependencies.
 */

import polygonClipping from 'polygon-clipping';
import {
  SpatialIndex,
  makeRect,
  rectIntersects,
  rectUnion,
  shapeBoundingBox,
  type Point,
  type Rect,
  type Shape,
} from '../core';

export interface MergedPolygon {
  readonly id: number;
  readonly clipPoly: polygonClipping.Polygon;
  readonly outer: readonly Point[];
  readonly bbox: Rect;
  readonly area: number;
  readonly isRect: boolean;
}

export function shapeToClipPolygon(shape: Shape): polygonClipping.Polygon {
  if (shape.kind === 'rect') {
    const { x1, y1, x2, y2 } = shape.rect;
    return [
      [
        [x1, y1],
        [x2, y1],
        [x2, y2],
        [x1, y2],
        [x1, y1],
      ],
    ];
  }
  const pts = shape.polygon.points.map((p): polygonClipping.Pair => [p.x, p.y]);
  const first = pts[0];
  if (first) pts.push(first);
  return [pts];
}

export function rectToClipPolygon(r: Rect): polygonClipping.Polygon {
  return [
    [
      [r.x1, r.y1],
      [r.x2, r.y1],
      [r.x2, r.y2],
      [r.x1, r.y2],
      [r.x1, r.y1],
    ],
  ];
}

function ringToPoints(ring: polygonClipping.Ring): Point[] {
  if (ring.length < 2) return [];
  return ring.slice(0, -1).map(([x, y]) => ({ x: Math.round(x), y: Math.round(y) }));
}

function ringBBox(pts: readonly Point[]): Rect {
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  for (const p of pts) {
    if (p.x < x1) x1 = p.x;
    if (p.y < y1) y1 = p.y;
    if (p.x > x2) x2 = p.x;
    if (p.y > y2) y2 = p.y;
  }
  return { x1, y1, x2, y2 };
}

export function clipPolyArea(poly: polygonClipping.Polygon): number {
  let total = 0;
  for (let rIdx = 0; rIdx < poly.length; rIdx++) {
    const ring = poly[rIdx] ?? [];
    let sum = 0;
    for (let i = 0; i < ring.length - 1; i++) {
      const a = ring[i];
      const b = ring[i + 1];
      if (!a || !b) continue;
      sum += a[0] * b[1] - b[0] * a[1];
    }
    const a = Math.abs(sum) / 2;
    total += rIdx === 0 ? a : -a;
  }
  return total;
}

/**
 * Merges touching/overlapping shapes on one layer by clustering connected components
 * via SpatialIndex first so 20k+ disjoint shapes run in O(N log N) time.
 */
export function mergeLayerShapesFast(shapes: readonly Shape[]): MergedPolygon[] {
  if (shapes.length === 0) return [];

  const n = shapes.length;
  const boxes = shapes.map(shapeBoundingBox);
  const index = new SpatialIndex<number>();
  index.load(boxes.map((rect, idx) => ({ rect, item: idx })));

  const visited = new Uint8Array(n);
  const result: MergedPolygon[] = [];
  let polyId = 0;

  for (let i = 0; i < n; i++) {
    if (visited[i]) continue;
    visited[i] = 1;
    const comp: number[] = [i];
    const queue: number[] = [i];

    while (queue.length > 0) {
      const cur = queue.pop();
      if (cur === undefined) break;
      const curBox = boxes[cur];
      if (!curBox) continue;
      const neighbors = index.search(curBox);
      for (const nb of neighbors) {
        if (visited[nb]) continue;
        const nbBox = boxes[nb];
        if (nbBox && rectIntersects(curBox, nbBox, true)) {
          visited[nb] = 1;
          comp.push(nb);
          queue.push(nb);
        }
      }
    }

    if (comp.length === 1) {
      const s = shapes[comp[0] ?? 0];
      const b = boxes[comp[0] ?? 0];
      if (s && b && s.kind === 'rect') {
        result.push({
          id: ++polyId,
          clipPoly: rectToClipPolygon(b),
          outer: [
            { x: b.x1, y: b.y1 },
            { x: b.x2, y: b.y1 },
            { x: b.x2, y: b.y2 },
            { x: b.x1, y: b.y2 },
          ],
          bbox: b,
          area: (b.x2 - b.x1) * (b.y2 - b.y1),
          isRect: true,
        });
        continue;
      }
    }

    const polys = comp
      .map((idx) => shapes[idx])
      .filter((s): s is Shape => Boolean(s))
      .map(shapeToClipPolygon);
    const [first, ...rest] = polys;
    if (!first) continue;
    const unioned = rest.length === 0 ? [first] : polygonClipping.union(first, ...rest);
    for (const poly of unioned) {
      const outer = ringToPoints(poly[0] ?? []);
      if (outer.length < 4) continue;
      const bbox = ringBBox(outer);
      result.push({
        id: ++polyId,
        clipPoly: poly,
        outer,
        bbox,
        area: clipPolyArea(poly),
        isRect: poly.length === 1 && outer.length === 4,
      });
    }
  }

  return result;
}

/** Checks interior horizontal/vertical chord widths of a Manhattan polygon against minWidth. */
export function findMinWidthViolations(poly: MergedPolygon, minWidth: number): Rect[] {
  if (poly.isRect) {
    const w = poly.bbox.x2 - poly.bbox.x1;
    const h = poly.bbox.y2 - poly.bbox.y1;
    return w < minWidth || h < minWidth ? [poly.bbox] : [];
  }

  const violations: Rect[] = [];
  const xs = Array.from(new Set(poly.outer.map((p) => p.x))).sort((a, b) => a - b);
  const ys = Array.from(new Set(poly.outer.map((p) => p.y))).sort((a, b) => a - b);

  // Horizontal scan strips -> check horizontal interior chord widths
  for (let j = 0; j < ys.length - 1; j++) {
    const y1 = ys[j];
    const y2 = ys[j + 1];
    if (y1 === undefined || y2 === undefined) continue;
    const yMid = (y1 + y2) / 2;
    const crossX: number[] = [];
    for (let k = 0; k < poly.outer.length; k++) {
      const a = poly.outer[k];
      const b = poly.outer[(k + 1) % poly.outer.length];
      if (!a || !b || a.x !== b.x) continue;
      const lo = Math.min(a.y, b.y);
      const hi = Math.max(a.y, b.y);
      if (yMid > lo && yMid < hi) crossX.push(a.x);
    }
    crossX.sort((a, b) => a - b);
    for (let k = 0; k + 1 < crossX.length; k += 2) {
      const xStart = crossX[k];
      const xEnd = crossX[k + 1];
      if (xStart !== undefined && xEnd !== undefined && xEnd - xStart < minWidth) {
        violations.push(makeRect(xStart, y1, xEnd, y2));
      }
    }
  }

  // Vertical scan strips -> check vertical interior chord heights
  for (let i = 0; i < xs.length - 1; i++) {
    const x1 = xs[i];
    const x2 = xs[i + 1];
    if (x1 === undefined || x2 === undefined) continue;
    const xMid = (x1 + x2) / 2;
    const crossY: number[] = [];
    for (let k = 0; k < poly.outer.length; k++) {
      const a = poly.outer[k];
      const b = poly.outer[(k + 1) % poly.outer.length];
      if (!a || !b || a.y !== b.y) continue;
      const lo = Math.min(a.x, b.x);
      const hi = Math.max(a.x, b.x);
      if (xMid > lo && xMid < hi) crossY.push(a.y);
    }
    crossY.sort((a, b) => a - b);
    for (let k = 0; k + 1 < crossY.length; k += 2) {
      const yStart = crossY[k];
      const yEnd = crossY[k + 1];
      if (yStart !== undefined && yEnd !== undefined && yEnd - yStart < minWidth) {
        violations.push(makeRect(x1, yStart, x2, yEnd));
      }
    }
  }

  return violations.slice(0, 4);
}

function pointToSegDist(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function minPolygonDistance(a: MergedPolygon, b: MergedPolygon): number {
  if (a.isRect && b.isRect) {
    const dx = Math.max(0, a.bbox.x1 - b.bbox.x2, b.bbox.x1 - a.bbox.x2);
    const dy = Math.max(0, a.bbox.y1 - b.bbox.y2, b.bbox.y1 - a.bbox.y2);
    return Math.hypot(dx, dy);
  }
  let minD = Infinity;
  const pa = a.outer;
  const pb = b.outer;
  for (let i = 0; i < pa.length; i++) {
    const a1 = pa[i];
    const a2 = pa[(i + 1) % pa.length];
    if (!a1 || !a2) continue;
    for (let j = 0; j < pb.length; j++) {
      const b1 = pb[j];
      const b2 = pb[(j + 1) % pb.length];
      if (!b1 || !b2) continue;
      minD = Math.min(
        minD,
        pointToSegDist(a1.x, a1.y, b1.x, b1.y, b2.x, b2.y),
        pointToSegDist(a2.x, a2.y, b1.x, b1.y, b2.x, b2.y),
        pointToSegDist(b1.x, b1.y, a1.x, a1.y, a2.x, a2.y),
        pointToSegDist(b2.x, b2.y, a1.x, a1.y, a2.x, a2.y),
      );
      if (minD === 0) return 0;
    }
  }
  return minD;
}

export function pairGapMarker(a: Rect, b: Rect): Rect {
  const x1 = Math.max(a.x1, b.x1);
  const x2 = Math.min(a.x2, b.x2);
  const y1 = Math.max(a.y1, b.y1);
  const y2 = Math.min(a.y2, b.y2);
  if (x1 <= x2 && y1 <= y2) return { x1, y1, x2, y2 };
  const u = rectUnion(a, b);
  return {
    x1: Math.min(a.x2, b.x2) <= Math.max(a.x1, b.x1) ? Math.min(a.x2, b.x2) : u.x1,
    y1: Math.min(a.y2, b.y2) <= Math.max(a.y1, b.y1) ? Math.min(a.y2, b.y2) : u.y1,
    x2: Math.min(a.x2, b.x2) <= Math.max(a.x1, b.x1) ? Math.max(a.x1, b.x1) : u.x2,
    y2: Math.min(a.y2, b.y2) <= Math.max(a.y1, b.y1) ? Math.max(a.y1, b.y1) : u.y2,
  };
}
