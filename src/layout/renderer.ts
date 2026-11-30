/**
 * High-FPS Canvas 2D layout renderer with per-layer batching, viewport culling,
 * fill patterns, hierarchy depth limit, and overlay hooks.
 */

import {
  applyTransformToPoint,
  applyTransformToRect,
  composeTransforms,
  expandInstanceTransforms,
  rectIntersects,
  shapeBoundingBox,
  type Cell,
  type Library,
  type Rect,
  type Shape,
  type TechFile,
  type Transform,
} from '../core';
import type { FillPattern, LayerId } from '../core/layers';
import { getInstanceWorldBBox, type SelectionItem, type SnapGuide } from './operations';
import {
  drawEdgeRulerBars,
  drawGuides,
  drawPreview,
  drawRulers,
  type ActiveDrawPreview,
  type OverlayMarker,
  type RulerLine,
} from './rendererOverlays';
import {
  computeAdaptiveGridStep,
  visibleWorldBounds,
  worldToScreen,
  type ScreenSize,
  type Viewport,
} from './viewport';

export type { ActiveDrawPreview, OverlayMarker, RulerLine } from './rendererOverlays';

export interface RenderOptions {
  readonly cell: Cell;
  readonly library: Library;
  readonly tech: TechFile;
  readonly viewport: Viewport;
  readonly size: ScreenSize;
  readonly theme: 'dark' | 'light';
  readonly coordUnit: 'um' | 'lambda';
  readonly maxHierarchyDepth: number;
  readonly selectedItems: readonly SelectionItem[];
  readonly guides: readonly SnapGuide[];
  readonly rulers: readonly RulerLine[];
  readonly preview: ActiveDrawPreview | null;
  readonly highlightedNetRects?: readonly Rect[];
  readonly drcMarkers?: readonly OverlayMarker[];
}

const patternCache = new Map<string, CanvasPattern | null>();

function getFillStyle(
  ctx: CanvasRenderingContext2D,
  color: string,
  pattern: FillPattern,
): string | CanvasPattern {
  if (pattern === 'solid') return color;
  const key = `${color}:${pattern}`;
  const cached = patternCache.get(key);
  if (cached) return cached;

  if (typeof document === 'undefined') return color;
  const tile = document.createElement('canvas');
  tile.width = 12;
  tile.height = 12;
  const tctx = tile.getContext('2d');
  if (!tctx) return color;

  tctx.strokeStyle = color;
  tctx.fillStyle = color;
  tctx.lineWidth = 1.25;

  if (pattern === 'hatched') {
    tctx.beginPath();
    tctx.moveTo(0, 12);
    tctx.lineTo(12, 0);
    tctx.moveTo(-6, 6);
    tctx.lineTo(6, -6);
    tctx.moveTo(6, 18);
    tctx.lineTo(18, 6);
    tctx.stroke();
  } else if (pattern === 'cross') {
    tctx.beginPath();
    tctx.moveTo(0, 0);
    tctx.lineTo(12, 12);
    tctx.moveTo(12, 0);
    tctx.lineTo(0, 12);
    tctx.stroke();
  } else if (pattern === 'dots') {
    tctx.fillRect(2, 2, 2, 2);
    tctx.fillRect(8, 8, 2, 2);
  } else if (pattern === 'stipple') {
    tctx.globalAlpha = 0.35;
    tctx.fillRect(0, 0, 12, 12);
    tctx.globalAlpha = 1;
    tctx.fillRect(1, 1, 2, 2);
    tctx.fillRect(7, 7, 2, 2);
  } else {
    tctx.globalAlpha = 0.08;
    tctx.fillRect(0, 0, 12, 12);
  }

  const created = ctx.createPattern(tile, 'repeat');
  patternCache.set(key, created);
  return created ?? color;
}

function collectVisibleShapes(
  cell: Cell,
  library: Library,
  viewBounds: Rect,
  maxDepth: number,
): Map<LayerId, Shape[]> {
  const byLayer = new Map<LayerId, Shape[]>();

  const pushShape = (shape: Shape) => {
    if (!rectIntersects(shapeBoundingBox(shape), viewBounds, true)) return;
    const list = byLayer.get(shape.layer) ?? [];
    list.push(shape);
    byLayer.set(shape.layer, list);
  };

  for (const s of cell.shapes) pushShape(s);

  function visitInst(
    targetName: string,
    accum: Transform,
    depth: number,
    active: Set<string>,
  ): void {
    if (depth > maxDepth || active.has(targetName)) return;
    const sub = library.cells[targetName];
    if (!sub) return;
    active.add(targetName);

    for (const s of sub.shapes) {
      const mapped =
        s.kind === 'rect'
          ? { ...s, rect: applyTransformToRect(accum, s.rect) }
          : {
              ...s,
              polygon: { points: s.polygon.points.map((pt) => applyTransformToPoint(accum, pt)) },
            };
      pushShape(mapped);
    }

    if (depth < maxDepth) {
      for (const childInst of sub.instances) {
        for (const exp of expandInstanceTransforms(childInst)) {
          visitInst(childInst.cellName, composeTransforms(accum, exp.transform), depth + 1, active);
        }
      }
    }
    active.delete(targetName);
  }

  for (const inst of cell.instances) {
    for (const exp of expandInstanceTransforms(inst)) {
      visitInst(inst.cellName, exp.transform, 1, new Set([cell.name]));
    }
  }
  return byLayer;
}

function drawShapePath(
  ctx: CanvasRenderingContext2D,
  shape: Shape,
  vp: Viewport,
  size: ScreenSize,
): void {
  if (shape.kind === 'rect') {
    const p1 = worldToScreen(vp, size, shape.rect.x1, shape.rect.y2);
    const p2 = worldToScreen(vp, size, shape.rect.x2, shape.rect.y1);
    ctx.rect(p1.x, p1.y, Math.max(1, p2.x - p1.x), Math.max(1, p2.y - p1.y));
    return;
  }
  const pts = shape.polygon.points;
  const first = pts[0];
  if (!first) return;
  const s0 = worldToScreen(vp, size, first.x, first.y);
  ctx.moveTo(s0.x, s0.y);
  for (let i = 1; i < pts.length; i++) {
    const pt = pts[i];
    if (!pt) continue;
    const sp = worldToScreen(vp, size, pt.x, pt.y);
    ctx.lineTo(sp.x, sp.y);
  }
  ctx.closePath();
}

export function renderLayoutCanvas(ctx: CanvasRenderingContext2D, opts: RenderOptions): void {
  const { cell, library, tech, viewport, size, theme } = opts;
  const isDark = theme === 'dark';

  ctx.save();
  ctx.fillStyle = isDark ? '#090d16' : '#f8fafc';
  ctx.fillRect(0, 0, size.width, size.height);

  const viewBounds = visibleWorldBounds(viewport, size);
  drawGrid(ctx, viewport, size, viewBounds, tech.gridDbu, isDark);

  const byLayer = collectVisibleShapes(cell, library, viewBounds, opts.maxHierarchyDepth);
  const orderedLayers = [...tech.layerOrder].sort(
    (a, b) => tech.layers[a].drawingOrder - tech.layers[b].drawingOrder,
  );

  for (const layerId of orderedLayers) {
    const layer = tech.layers[layerId];
    if (!layer.visible) continue;
    const items = byLayer.get(layerId);
    if (!items || items.length === 0) continue;

    ctx.save();
    ctx.fillStyle = getFillStyle(ctx, layer.color, layer.fillPattern);
    ctx.strokeStyle = layer.color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const shape of items) drawShapePath(ctx, shape, viewport, size);
    ctx.globalAlpha = 0.45;
    ctx.fill();
    ctx.globalAlpha = 0.9;
    ctx.stroke();
    ctx.restore();
  }

  drawInstancesAndPorts(ctx, cell, library, viewport, size, isDark);
  drawSelections(ctx, cell, library, viewport, size, opts.selectedItems);

  if (opts.highlightedNetRects && opts.highlightedNetRects.length > 0) {
    ctx.save();
    ctx.strokeStyle = '#fde047';
    ctx.fillStyle = 'rgba(253, 224, 71, 0.28)';
    ctx.lineWidth = 2;
    for (const r of opts.highlightedNetRects) {
      const p1 = worldToScreen(viewport, size, r.x1, r.y2);
      const p2 = worldToScreen(viewport, size, r.x2, r.y1);
      ctx.fillRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
      ctx.strokeRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
    }
    ctx.restore();
  }

  if (opts.drcMarkers && opts.drcMarkers.length > 0) {
    ctx.save();
    for (const m of opts.drcMarkers) {
      const p1 = worldToScreen(viewport, size, m.rect.x1, m.rect.y2);
      const p2 = worldToScreen(viewport, size, m.rect.x2, m.rect.y1);
      ctx.strokeStyle = m.color;
      ctx.fillStyle = 'rgba(239, 68, 68, 0.24)';
      ctx.lineWidth = 2;
      const w = Math.max(8, p2.x - p1.x);
      const h = Math.max(8, p2.y - p1.y);
      ctx.fillRect(p1.x, p1.y, w, h);
      ctx.strokeRect(p1.x, p1.y, w, h);
    }
    ctx.restore();
  }

  drawGuides(ctx, viewport, size, opts.guides);
  drawRulers(ctx, viewport, size, opts.rulers, opts.coordUnit, tech.lambdaNm);
  if (opts.preview) {
    drawPreview(ctx, opts.preview, library, tech, viewport, size, opts.coordUnit);
  }
  drawEdgeRulerBars(ctx, viewport, size, viewBounds, tech.lambdaNm, opts.coordUnit, isDark);

  ctx.restore();
}

function drawGrid(
  ctx: CanvasRenderingContext2D,
  vp: Viewport,
  size: ScreenSize,
  bounds: Rect,
  baseGridDbu: number,
  isDark: boolean,
): void {
  const { minorDbu, majorDbu } = computeAdaptiveGridStep(vp.scale, baseGridDbu);
  const startX = Math.floor(bounds.x1 / minorDbu) * minorDbu;
  const startY = Math.floor(bounds.y1 / minorDbu) * minorDbu;
  ctx.save();
  ctx.lineWidth = 1;
  for (let x = startX; x <= bounds.x2; x += minorDbu) {
    const sx = worldToScreen(vp, size, x, 0).x;
    const isMajor = x % majorDbu === 0;
    ctx.strokeStyle =
      x === 0
        ? 'rgba(59, 130, 246, 0.45)'
        : isMajor
          ? isDark
            ? 'rgba(148, 163, 184, 0.16)'
            : 'rgba(100, 116, 139, 0.2)'
          : isDark
            ? 'rgba(148, 163, 184, 0.06)'
            : 'rgba(100, 116, 139, 0.08)';
    ctx.beginPath();
    ctx.moveTo(Math.round(sx) + 0.5, 0);
    ctx.lineTo(Math.round(sx) + 0.5, size.height);
    ctx.stroke();
  }
  for (let y = startY; y <= bounds.y2; y += minorDbu) {
    const sy = worldToScreen(vp, size, 0, y).y;
    const isMajor = y % majorDbu === 0;
    ctx.strokeStyle =
      y === 0
        ? 'rgba(59, 130, 246, 0.45)'
        : isMajor
          ? isDark
            ? 'rgba(148, 163, 184, 0.16)'
            : 'rgba(100, 116, 139, 0.2)'
          : isDark
            ? 'rgba(148, 163, 184, 0.06)'
            : 'rgba(100, 116, 139, 0.08)';
    ctx.beginPath();
    ctx.moveTo(0, Math.round(sy) + 0.5);
    ctx.lineTo(size.width, Math.round(sy) + 0.5);
    ctx.stroke();
  }
  ctx.restore();
}

function drawInstancesAndPorts(
  ctx: CanvasRenderingContext2D,
  cell: Cell,
  library: Library,
  vp: Viewport,
  size: ScreenSize,
  isDark: boolean,
): void {
  ctx.save();
  ctx.font = '11px ui-monospace, monospace';
  for (const inst of cell.instances) {
    const bbox = getInstanceWorldBBox(inst, library);
    if (!bbox) continue;
    const p1 = worldToScreen(vp, size, bbox.x1, bbox.y2);
    const p2 = worldToScreen(vp, size, bbox.x2, bbox.y1);
    ctx.strokeStyle = isDark ? 'rgba(226, 232, 240, 0.45)' : 'rgba(30, 41, 59, 0.45)';
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
    ctx.setLineDash([]);
    ctx.fillStyle = isDark ? '#cbd5e1' : '#334155';
    ctx.fillText(`${inst.id} (${inst.cellName})`, p1.x + 4, p1.y + 13);
  }
  for (const port of cell.ports) {
    const p1 = worldToScreen(vp, size, port.rect.x1, port.rect.y2);
    const p2 = worldToScreen(vp, size, port.rect.x2, port.rect.y1);
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
    ctx.fillStyle = '#fde047';
    ctx.fillText(port.name, p1.x + 3, (p1.y + p2.y) / 2 + 4);
  }
  for (const lbl of cell.labels) {
    const sp = worldToScreen(vp, size, lbl.position.x, lbl.position.y);
    ctx.fillStyle = isDark ? '#fef08a' : '#854d0e';
    ctx.fillText(lbl.text, sp.x + 4, sp.y - 4);
  }
  ctx.restore();
}

function drawSelections(
  ctx: CanvasRenderingContext2D,
  cell: Cell,
  library: Library,
  vp: Viewport,
  size: ScreenSize,
  selected: readonly SelectionItem[],
): void {
  if (selected.length === 0) return;
  const selSet = new Set(selected.map((s) => `${s.kind}:${s.id}`));
  ctx.save();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  for (const s of cell.shapes) {
    if (!selSet.has(`shape:${s.id}`)) continue;
    ctx.beginPath();
    drawShapePath(ctx, s, vp, size);
    ctx.stroke();
  }
  for (const inst of cell.instances) {
    if (!selSet.has(`instance:${inst.id}`)) continue;
    const b = getInstanceWorldBBox(inst, library);
    if (!b) continue;
    const p1 = worldToScreen(vp, size, b.x1, b.y2);
    const p2 = worldToScreen(vp, size, b.x2, b.y1);
    ctx.strokeRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
  }
  ctx.restore();
}
