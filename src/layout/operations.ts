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
import {
  roundToGridDbu,
  snapPoint,
  type SnapCandidates,
  type SnapGuide,
  type SnapKind,
} from './viewport';

export {
  alignShapes,
  distributeShapes,
  mergeSameLayerShapes,
  splitShapeIntoRects,
  transformShapesAroundCenter,
  type AlignMode,
  type DistributeMode,
} from './booleanOps';

export type { SnapGuide, SnapKind } from './viewport';

export type SelectionItem =
  | { readonly kind: 'shape'; readonly id: string }
  | { readonly kind: 'instance'; readonly id: string }
  | { readonly kind: 'label'; readonly id: string }
  | { readonly kind: 'port'; readonly id: string };

export interface SnapResult {
  readonly point: Point;
  readonly guides: readonly SnapGuide[];
  readonly snapKind: SnapKind;
}

export function snapToGrid(value: number, gridDbu: number): number {
  return roundToGridDbu(value, gridDbu);
}

export function collectSnapCandidates(
  cell: Cell,
  library: Library,
  excludeShapeIds: ReadonlySet<string> = new Set(),
): SnapCandidates {
  const xEdges: number[] = [];
  const yEdges: number[] = [];
  const corners: Point[] = [];

  for (const s of cell.shapes) {
    if (excludeShapeIds.has(s.id)) continue;
    const b = shapeBoundingBox(s);
    xEdges.push(b.x1, b.x2, Math.round((b.x1 + b.x2) / 2));
    yEdges.push(b.y1, b.y2, Math.round((b.y1 + b.y2) / 2));
    corners.push(
      { x: b.x1, y: b.y1 },
      { x: b.x1, y: b.y2 },
      { x: b.x2, y: b.y1 },
      { x: b.x2, y: b.y2 },
    );
  }
  for (const inst of cell.instances) {
    const b = getInstanceWorldBBox(inst, library);
    if (!b) continue;
    xEdges.push(b.x1, b.x2);
    yEdges.push(b.y1, b.y2);
    corners.push(
      { x: b.x1, y: b.y1 },
      { x: b.x1, y: b.y2 },
      { x: b.x2, y: b.y1 },
      { x: b.x2, y: b.y2 },
    );
  }
  return { xEdges, yEdges, corners };
}

export function snapPointWithGuides(
  raw: Point,
  cell: Cell,
  library: Library,
  gridDbu: number,
  toleranceDbu: number,
  excludeShapeIds: ReadonlySet<string> = new Set(),
): SnapResult {
  const candidates = collectSnapCandidates(cell, library, excludeShapeIds);
  return snapPoint(raw, gridDbu, candidates, toleranceDbu, 1);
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

function normalizeRect(r: Rect): Rect {
  return {
    x1: Math.min(r.x1, r.x2),
    y1: Math.min(r.y1, r.y2),
    x2: Math.max(r.x1, r.x2),
    y2: Math.max(r.y1, r.y2),
  };
}

export function hitTestShape(shape: Shape, p: Point, toleranceDbu = 0): boolean {
  const bbox = normalizeRect(shapeBoundingBox(shape));
  const padded = {
    x1: bbox.x1 - toleranceDbu,
    y1: bbox.y1 - toleranceDbu,
    x2: bbox.x2 + toleranceDbu,
    y2: bbox.y2 + toleranceDbu,
  };
  if (!rectContainsPoint(padded, p)) return false;
  if (shape.kind === 'rect') return true;
  if (polygonContainsPoint(shape.polygon, p)) return true;
  if (toleranceDbu <= 0) return false;
  const pts = shape.polygon.points;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    if (!a || !b) continue;
    const minX = Math.min(a.x, b.x) - toleranceDbu;
    const maxX = Math.max(a.x, b.x) + toleranceDbu;
    const minY = Math.min(a.y, b.y) - toleranceDbu;
    const maxY = Math.max(a.y, b.y) + toleranceDbu;
    if (p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY) return true;
  }
  return false;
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
    const nr = makeRect(port.rect.x1, port.rect.y1, port.rect.x2, port.rect.y2);
    const paddedPort: Rect = {
      x1: nr.x1 - toleranceDbu,
      y1: nr.y1 - toleranceDbu,
      x2: nr.x2 + toleranceDbu,
      y2: nr.y2 + toleranceDbu,
    };
    if (rectContainsPoint(paddedPort, p)) return { kind: 'port', id: port.id };
  }

  const labelLayer = tech.layers.labels;
  if (labelLayer.visible && labelLayer.selectable) {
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
  }

  const sortedShapes = [...cell.shapes]
    .reverse()
    .sort((a, b) => tech.layers[b.layer].drawingOrder - tech.layers[a.layer].drawingOrder);
  for (const shape of sortedShapes) {
    const layer = tech.layers[shape.layer];
    if (!layer.visible || !layer.selectable) continue;
    if (hitTestShape(shape, p, toleranceDbu)) return { kind: 'shape', id: shape.id };
  }

  for (let i = cell.instances.length - 1; i >= 0; i--) {
    const inst = cell.instances[i];
    if (!inst) continue;
    const bbox = getInstanceWorldBBox(inst, library);
    if (!bbox) continue;
    const paddedInst: Rect = {
      x1: bbox.x1 - toleranceDbu,
      y1: bbox.y1 - toleranceDbu,
      x2: bbox.x2 + toleranceDbu,
      y2: bbox.y2 + toleranceDbu,
    };
    if (rectContainsPoint(paddedInst, p)) return { kind: 'instance', id: inst.id };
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
    if (matches(normalizeRect(shapeBoundingBox(s)))) hits.push({ kind: 'shape', id: s.id });
  }
  for (const inst of cell.instances) {
    const b = getInstanceWorldBBox(inst, library);
    if (b && matches(b)) hits.push({ kind: 'instance', id: inst.id });
  }
  for (const port of cell.ports) {
    const layer = tech.layers[port.layer];
    if (!layer.visible || !layer.selectable) continue;
    if (matches(normalizeRect(port.rect))) hits.push({ kind: 'port', id: port.id });
  }
  if (tech.layers.labels.visible && tech.layers.labels.selectable) {
    for (const lbl of cell.labels) {
      const ptRect = makeRect(lbl.position.x, lbl.position.y, lbl.position.x, lbl.position.y);
      if (matches(ptRect)) hits.push({ kind: 'label', id: lbl.id });
    }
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

export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export function getRectHandlePoints(
  rect: Rect,
): ReadonlyArray<{ handle: ResizeHandle; pt: Point }> {
  const r = makeRect(rect.x1, rect.y1, rect.x2, rect.y2);
  const cx = Math.round((r.x1 + r.x2) / 2);
  const cy = Math.round((r.y1 + r.y2) / 2);
  return [
    { handle: 'nw', pt: { x: r.x1, y: r.y2 } },
    { handle: 'ne', pt: { x: r.x2, y: r.y2 } },
    { handle: 'se', pt: { x: r.x2, y: r.y1 } },
    { handle: 'sw', pt: { x: r.x1, y: r.y1 } },
    { handle: 'n', pt: { x: cx, y: r.y2 } },
    { handle: 'e', pt: { x: r.x2, y: cy } },
    { handle: 's', pt: { x: cx, y: r.y1 } },
    { handle: 'w', pt: { x: r.x1, y: cy } },
  ];
}

export function hitTestResizeHandle(
  rect: Rect,
  p: Point,
  toleranceDbu: number,
): ResizeHandle | null {
  let best: ResizeHandle | null = null;
  let bestDist = toleranceDbu;
  for (const { handle, pt } of getRectHandlePoints(rect)) {
    const d = Math.hypot(p.x - pt.x, p.y - pt.y);
    if (d <= bestDist) {
      bestDist = d;
      best = handle;
    }
  }
  return best;
}

export function computeResizedRect(initial: Rect, handle: ResizeHandle, target: Point): Rect {
  const r = makeRect(initial.x1, initial.y1, initial.x2, initial.y2);
  let x1 = r.x1;
  let y1 = r.y1;
  let x2 = r.x2;
  let y2 = r.y2;
  if (handle.includes('w')) x1 = target.x;
  if (handle.includes('e')) x2 = target.x;
  if (handle.includes('s')) y1 = target.y;
  if (handle.includes('n')) y2 = target.y;
  return makeRect(x1, y1, x2, y2);
}

export function polygonFromOrthogonalPoints(points: readonly Point[]): ManhattanPolygon | null {
  if (points.length < 4) return null;
  try {
    return makeManhattanPolygon(points);
  } catch {
    return null;
  }
}
