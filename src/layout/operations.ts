/**
 * Pure layout editor operations: hit-testing, selection, snapping, alignment guides, and path expansion.
 * Re-exports boolean/alignment operations from ./booleanOps.
 * Zero DOM or React dependencies.
 */

import {
  applyTransformToPoint,
  applyTransformToRect,
  boundingBoxOfRects,
  makeManhattanPolygon,
  makeRect,
  polygonContainsPoint,
  rectContainsPoint,
  rectContainsRect,
  rectIntersects,
  shapeBoundingBox,
  type Cell,
  type Instance,
  type Library,
  type ManhattanPolygon,
  type Point,
  type Rect,
  type Shape,
  type TechFile,
} from '../core';
import { getCellBoundingBox } from '../core/flatten';

export {
  alignShapes,
  distributeShapes,
  mergeSameLayerShapes,
  splitShapeIntoRects,
  transformShapesAroundCenter,
  type AlignMode,
  type DistributeMode,
} from './booleanOps';

export type SelectionItem =
  | { readonly kind: 'shape'; readonly id: string }
  | { readonly kind: 'instance'; readonly id: string }
  | { readonly kind: 'label'; readonly id: string }
  | { readonly kind: 'port'; readonly id: string };

export interface SnapGuide {
  readonly axis: 'x' | 'y';
  readonly value: number;
}

export interface SnapResult {
  readonly point: Point;
  readonly guides: readonly SnapGuide[];
}

export function snapToGrid(value: number, gridDbu: number): number {
  if (gridDbu <= 1) return Math.round(value);
  return Math.round(value / gridDbu) * gridDbu;
}

export function snapPointWithGuides(
  raw: Point,
  cell: Cell,
  library: Library,
  gridDbu: number,
  toleranceDbu: number,
  excludeShapeIds: ReadonlySet<string> = new Set(),
): SnapResult {
  const xTargets: number[] = [];
  const yTargets: number[] = [];

  for (const s of cell.shapes) {
    if (excludeShapeIds.has(s.id)) continue;
    const b = shapeBoundingBox(s);
    xTargets.push(b.x1, b.x2, Math.round((b.x1 + b.x2) / 2));
    yTargets.push(b.y1, b.y2, Math.round((b.y1 + b.y2) / 2));
  }
  for (const inst of cell.instances) {
    const b = getInstanceWorldBBox(inst, library);
    if (!b) continue;
    xTargets.push(b.x1, b.x2);
    yTargets.push(b.y1, b.y2);
  }

  let bestX = snapToGrid(raw.x, gridDbu);
  let bestDx = toleranceDbu + 1;
  let snappedX = false;
  for (const tx of xTargets) {
    const d = Math.abs(raw.x - tx);
    if (d <= toleranceDbu && d < bestDx) {
      bestDx = d;
      bestX = tx;
      snappedX = true;
    }
  }

  let bestY = snapToGrid(raw.y, gridDbu);
  let bestDy = toleranceDbu + 1;
  let snappedY = false;
  for (const ty of yTargets) {
    const d = Math.abs(raw.y - ty);
    if (d <= toleranceDbu && d < bestDy) {
      bestDy = d;
      bestY = ty;
      snappedY = true;
    }
  }

  const guides: SnapGuide[] = [];
  if (snappedX) guides.push({ axis: 'x', value: bestX });
  if (snappedY) guides.push({ axis: 'y', value: bestY });
  return { point: { x: bestX, y: bestY }, guides };
}

export function getInstanceWorldBBox(inst: Instance, library: Library): Rect | null {
  const localBox = getCellBoundingBox(library, inst.cellName);
  if (!localBox) return null;
  if (!inst.array) {
    return applyTransformToRect(inst.transform, localBox);
  }
  const rects: Rect[] = [];
  for (let r = 0; r < inst.array.rows; r++) {
    for (let c = 0; c < inst.array.cols; c++) {
      const p1 = applyTransformToPoint(inst.transform, {
        x: localBox.x1 + c * inst.array.colPitchDbu,
        y: localBox.y1 + r * inst.array.rowPitchDbu,
      });
      const p2 = applyTransformToPoint(inst.transform, {
        x: localBox.x2 + c * inst.array.colPitchDbu,
        y: localBox.y2 + r * inst.array.rowPitchDbu,
      });
      rects.push(makeRect(p1.x, p1.y, p2.x, p2.y));
    }
  }
  return boundingBoxOfRects(rects);
}

export function hitTestShape(shape: Shape, p: Point, toleranceDbu = 0): boolean {
  const bbox = shapeBoundingBox(shape);
  const padded = {
    x1: bbox.x1 - toleranceDbu,
    y1: bbox.y1 - toleranceDbu,
    x2: bbox.x2 + toleranceDbu,
    y2: bbox.y2 + toleranceDbu,
  };
  if (!rectContainsPoint(padded, p)) return false;
  if (shape.kind === 'rect') return true;
  return polygonContainsPoint(shape.polygon, p);
}

export function hitTestCell(
  cell: Cell,
  library: Library,
  tech: TechFile,
  p: Point,
  toleranceDbu = 40,
): SelectionItem | null {
  for (let i = cell.ports.length - 1; i >= 0; i--) {
    const port = cell.ports[i];
    if (!port) continue;
    const layer = tech.layers[port.layer];
    if (!layer.visible || !layer.selectable) continue;
    if (rectContainsPoint(port.rect, p)) return { kind: 'port', id: port.id };
  }

  for (let i = cell.labels.length - 1; i >= 0; i--) {
    const lbl = cell.labels[i];
    if (!lbl) continue;
    if (
      Math.abs(lbl.position.x - p.x) <= toleranceDbu * 3 &&
      Math.abs(lbl.position.y - p.y) <= toleranceDbu * 3
    ) {
      return { kind: 'label', id: lbl.id };
    }
  }

  const sortedShapes = [...cell.shapes].sort(
    (a, b) => tech.layers[b.layer].drawingOrder - tech.layers[a.layer].drawingOrder,
  );
  for (const shape of sortedShapes) {
    const layer = tech.layers[shape.layer];
    if (!layer.visible || !layer.selectable) continue;
    if (hitTestShape(shape, p, toleranceDbu)) return { kind: 'shape', id: shape.id };
  }

  for (let i = cell.instances.length - 1; i >= 0; i--) {
    const inst = cell.instances[i];
    if (!inst) continue;
    const bbox = getInstanceWorldBBox(inst, library);
    if (bbox && rectContainsPoint(bbox, p)) return { kind: 'instance', id: inst.id };
  }
  return null;
}

export function selectByBox(
  cell: Cell,
  library: Library,
  tech: TechFile,
  box: Rect,
  mode: 'window' | 'crossing',
): SelectionItem[] {
  const hits: SelectionItem[] = [];
  const matches = (target: Rect): boolean =>
    mode === 'window' ? rectContainsRect(box, target) : rectIntersects(box, target, true);

  for (const s of cell.shapes) {
    const layer = tech.layers[s.layer];
    if (!layer.visible || !layer.selectable) continue;
    if (matches(shapeBoundingBox(s))) hits.push({ kind: 'shape', id: s.id });
  }
  for (const inst of cell.instances) {
    const b = getInstanceWorldBBox(inst, library);
    if (b && matches(b)) hits.push({ kind: 'instance', id: inst.id });
  }
  for (const port of cell.ports) {
    if (matches(port.rect)) hits.push({ kind: 'port', id: port.id });
  }
  for (const lbl of cell.labels) {
    const ptRect = makeRect(lbl.position.x, lbl.position.y, lbl.position.x, lbl.position.y);
    if (matches(ptRect)) hits.push({ kind: 'label', id: lbl.id });
  }
  return hits;
}

export function pathToRects(points: readonly Point[], widthDbu: number): Rect[] {
  if (points.length < 2 || widthDbu <= 0) return [];
  const half = Math.round(widthDbu / 2);
  const rects: Rect[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (!a || !b || (a.x === b.x && a.y === b.y)) continue;
    if (a.x === b.x) {
      rects.push(
        makeRect(a.x - half, Math.min(a.y, b.y) - half, a.x + half, Math.max(a.y, b.y) + half),
      );
    } else if (a.y === b.y) {
      rects.push(
        makeRect(Math.min(a.x, b.x) - half, a.y - half, Math.max(a.x, b.x) + half, a.y + half),
      );
    } else {
      rects.push(
        makeRect(Math.min(a.x, b.x) - half, a.y - half, Math.max(a.x, b.x) + half, a.y + half),
      );
      rects.push(
        makeRect(b.x - half, Math.min(a.y, b.y) - half, b.x + half, Math.max(a.y, b.y) + half),
      );
    }
  }
  return rects;
}

export function polygonFromOrthogonalPoints(points: readonly Point[]): ManhattanPolygon | null {
  if (points.length < 4) return null;
  try {
    return makeManhattanPolygon(points);
  } catch {
    return null;
  }
}
