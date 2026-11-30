/**
 * Pure boolean & alignment layout operations (merge, split, align, distribute, center transform).
 * Zero DOM or React dependencies.
 */

import polygonClipping from 'polygon-clipping';
import {
  boundingBoxOfRects,
  makeManhattanPolygon,
  makeRect,
  makeTransform,
  polygonBoundingBox,
  rectHeight,
  rectWidth,
  shapeBoundingBox,
  transformShape,
  type Shape,
  type Transform,
} from '../core';

function shapeToClipPoly(shape: Shape): polygonClipping.Polygon {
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

function clipRingToShape(
  ring: polygonClipping.Ring,
  layer: Shape['layer'],
  id: string,
  netName?: string,
): Shape {
  const open = ring.slice(0, -1).map(([x, y]) => ({ x: Math.round(x), y: Math.round(y) }));
  if (open.length === 4) {
    const xs = open.map((p) => p.x);
    const ys = open.map((p) => p.y);
    const rect = makeRect(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
    return netName !== undefined
      ? { id, kind: 'rect', layer, rect, netName }
      : { id, kind: 'rect', layer, rect };
  }
  const polygon = makeManhattanPolygon(open);
  return netName !== undefined
    ? { id, kind: 'polygon', layer, polygon, netName }
    : { id, kind: 'polygon', layer, polygon };
}

/** Merges same-layer overlapping/touching shapes via polygon-clipping union. */
export function mergeSameLayerShapes(shapes: readonly Shape[], idFactory: () => string): Shape[] {
  if (shapes.length <= 1) return [...shapes];
  const layer = shapes[0]?.layer;
  if (!layer) return [];
  if (shapes.some((s) => s.layer !== layer)) {
    throw new Error('All shapes passed to mergeSameLayerShapes must be on the same layer');
  }
  const netName = shapes.find((s) => s.netName)?.netName;
  const polys = shapes.map(shapeToClipPoly);
  const [first, ...rest] = polys;
  if (!first) return [];
  const merged = polygonClipping.union(first, ...rest);
  return merged.map((poly) => {
    const outer = poly[0] ?? [];
    return clipRingToShape(outer, layer, idFactory(), netName);
  });
}

/** Splits a Manhattan polygon (or rect) into disjoint horizontal rectangles. */
export function splitShapeIntoRects(shape: Shape, idFactory: () => string): Shape[] {
  if (shape.kind === 'rect') return [shape];
  const pts = shape.polygon.points;
  const ys = Array.from(new Set(pts.map((p) => p.y))).sort((a, b) => a - b);
  const clipPoly = shapeToClipPoly(shape);
  const out: Shape[] = [];

  for (let i = 0; i < ys.length - 1; i++) {
    const y1 = ys[i];
    const y2 = ys[i + 1];
    if (y1 === undefined || y2 === undefined || y1 >= y2) continue;
    const bbox = polygonBoundingBox(shape.polygon);
    const band: polygonClipping.Polygon = [
      [
        [bbox.x1 - 10, y1],
        [bbox.x2 + 10, y1],
        [bbox.x2 + 10, y2],
        [bbox.x1 - 10, y2],
        [bbox.x1 - 10, y1],
      ],
    ];
    const pieces = polygonClipping.intersection(clipPoly, band);
    for (const p of pieces) {
      const ring = p[0] ?? [];
      const xs = ring.map(([x]) => Math.round(x));
      const rect = makeRect(Math.min(...xs), y1, Math.max(...xs), y2);
      if (rectWidth(rect) > 0 && rectHeight(rect) > 0) {
        out.push(
          shape.netName !== undefined
            ? { id: idFactory(), kind: 'rect', layer: shape.layer, rect, netName: shape.netName }
            : { id: idFactory(), kind: 'rect', layer: shape.layer, rect },
        );
      }
    }
  }
  return out;
}

export type AlignMode = 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom';
export type DistributeMode = 'horizontal' | 'vertical';

export function alignShapes(shapes: readonly Shape[], mode: AlignMode): Shape[] {
  if (shapes.length < 2) return [...shapes];
  const boxes = shapes.map(shapeBoundingBox);
  const overall = boundingBoxOfRects(boxes);
  if (!overall) return [...shapes];
  const overallCx = Math.round((overall.x1 + overall.x2) / 2);
  const overallCy = Math.round((overall.y1 + overall.y2) / 2);

  return shapes.map((s, idx) => {
    const b = boxes[idx];
    if (!b) return s;
    let dx = 0;
    let dy = 0;
    switch (mode) {
      case 'left':
        dx = overall.x1 - b.x1;
        break;
      case 'right':
        dx = overall.x2 - b.x2;
        break;
      case 'centerX':
        dx = overallCx - Math.round((b.x1 + b.x2) / 2);
        break;
      case 'bottom':
        dy = overall.y1 - b.y1;
        break;
      case 'top':
        dy = overall.y2 - b.y2;
        break;
      case 'centerY':
        dy = overallCy - Math.round((b.y1 + b.y2) / 2);
        break;
    }
    return transformShape(s, makeTransform(dx, dy, 0, false));
  });
}

export function distributeShapes(shapes: readonly Shape[], mode: DistributeMode): Shape[] {
  if (shapes.length < 3) return [...shapes];
  const entries = shapes.map((shape, index) => ({
    shape,
    index,
    box: shapeBoundingBox(shape),
  }));

  if (mode === 'horizontal') {
    entries.sort((a, b) => a.box.x1 - b.box.x1);
    const first = entries[0];
    const last = entries[entries.length - 1];
    if (!first || !last) return [...shapes];
    const totalSpan = last.box.x2 - first.box.x1;
    const sumWidths = entries.reduce((acc, e) => acc + rectWidth(e.box), 0);
    const gap = (totalSpan - sumWidths) / (entries.length - 1);
    let cursor = first.box.x1;
    const shifted = new Map<string, Shape>();
    for (const e of entries) {
      const dx = Math.round(cursor - e.box.x1);
      shifted.set(e.shape.id, transformShape(e.shape, makeTransform(dx, 0, 0, false)));
      cursor += rectWidth(e.box) + gap;
    }
    return shapes.map((s) => shifted.get(s.id) ?? s);
  }

  entries.sort((a, b) => a.box.y1 - b.box.y1);
  const first = entries[0];
  const last = entries[entries.length - 1];
  if (!first || !last) return [...shapes];
  const totalSpan = last.box.y2 - first.box.y1;
  const sumHeights = entries.reduce((acc, e) => acc + rectHeight(e.box), 0);
  const gap = (totalSpan - sumHeights) / (entries.length - 1);
  let cursor = first.box.y1;
  const shifted = new Map<string, Shape>();
  for (const e of entries) {
    const dy = Math.round(cursor - e.box.y1);
    shifted.set(e.shape.id, transformShape(e.shape, makeTransform(0, dy, 0, false)));
    cursor += rectHeight(e.box) + gap;
  }
  return shapes.map((s) => shifted.get(s.id) ?? s);
}

/** Rotates or flips shapes around their combined bounding-box center. */
export function transformShapesAroundCenter(
  shapes: readonly Shape[],
  rotation: 0 | 90 | 180 | 270,
  mirrorX: boolean,
): Shape[] {
  if (shapes.length === 0) return [];
  const overall = boundingBoxOfRects(shapes.map(shapeBoundingBox));
  if (!overall) return [...shapes];
  const cx = Math.round((overall.x1 + overall.x2) / 2);
  const cy = Math.round((overall.y1 + overall.y2) / 2);
  const t: Transform = makeTransform(cx, cy, rotation, mirrorX);
  const back: Transform = makeTransform(-cx, -cy, 0, false);
  return shapes.map((s) => transformShape(transformShape(s, back), t));
}
