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
import {
  getInstanceWorldBBox,
  getRectHandlePoints,
  type SelectionItem,
  type SnapGuide,
} from './operations';
import {
  drawCursorCrosshair,
  drawEdgeRulerBars,
  drawGrid,
  drawGuides,
  drawInstancesAndPorts,
  drawPreview,
  drawRulers,
  type ActiveDrawPreview,
  type OverlayMarker,
  type RulerLine,
} from './rendererOverlays';
import {
  dbuCameraToViewport,
  viewportToDbuCamera,
  visibleWorldBounds,
  worldToScreen,
  type DbuCamera,
  type ScreenSize,
  type Viewport,
} from './viewport';

export type { ActiveDrawPreview, OverlayMarker, RulerLine } from './rendererOverlays';

export interface RenderOptions {
  readonly cell: Cell;
  readonly library: Library;
  readonly tech: TechFile;
  readonly viewport: Viewport;
  readonly camera?: DbuCamera;
  readonly dpr?: number;
  readonly size: ScreenSize;
  readonly theme: 'dark' | 'light';
  readonly canvasBg?: string;
  readonly gridMinor?: string;
  readonly gridMajor?: string;
  readonly showGrid?: boolean;
  readonly showNetNames?: boolean;
  readonly showDrcMarkers?: boolean;
  readonly showPinLabels?: boolean;
  readonly coordUnit: 'um' | 'lambda';
  readonly maxHierarchyDepth: number;
  readonly selectedItems: readonly SelectionItem[];
  readonly guides: readonly SnapGuide[];
  readonly rulers: readonly RulerLine[];
  readonly preview: ActiveDrawPreview | null;
  readonly cursorWorld?: { readonly x: number; readonly y: number } | null;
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
  const [first, ...rest] = shape.polygon.points;
  if (!first) return;
  const s0 = worldToScreen(vp, size, first.x, first.y);
  ctx.moveTo(s0.x, s0.y);
  for (const pt of rest) {
    const sp = worldToScreen(vp, size, pt.x, pt.y);
    ctx.lineTo(sp.x, sp.y);
  }
  ctx.closePath();
}

export function renderLayoutCanvas(ctx: CanvasRenderingContext2D, opts: RenderOptions): void {
  const { cell, library, tech, size, theme } = opts;
  const isDark = theme === 'dark';
  const dpr = opts.dpr ?? 1;
  const cam = opts.camera ?? viewportToDbuCamera(opts.viewport, size);
  const viewport = opts.camera ? dbuCameraToViewport(opts.camera, size) : opts.viewport;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size.width, size.height);
  ctx.save();
  ctx.fillStyle = opts.canvasBg ?? (isDark ? '#080A0F' : '#F8FAFC');
  ctx.fillRect(0, 0, size.width, size.height);

  const viewBounds = visibleWorldBounds(viewport, size);
  if (opts.showGrid !== false) {
    drawGrid(ctx, viewport, size, viewBounds, tech.gridDbu, isDark, opts.gridMinor, opts.gridMajor);
  }

  const byLayer = collectVisibleShapes(cell, library, viewBounds, opts.maxHierarchyDepth);
  const orderedLayers = [...tech.layerOrder].sort(
    (a, b) => tech.layers[a].drawingOrder - tech.layers[b].drawingOrder,
  );

  // World-space shape & highlight pass in exact translate -> scale camera transform order
  ctx.save();
  ctx.translate(cam.panX, cam.panY);
  ctx.scale(cam.zoom, cam.zoom);

  for (const layerId of orderedLayers) {
    const layer = tech.layers[layerId];
    if (!layer.visible) continue;
    const items = byLayer.get(layerId);
    if (!items || items.length === 0) continue;

    ctx.save();
    ctx.fillStyle = getFillStyle(ctx, layer.color, layer.fillPattern);
    ctx.strokeStyle = layer.color;
    ctx.lineWidth = 1 / cam.zoom;
    ctx.beginPath();
    for (const shape of items) {
      if (shape.kind === 'rect') {
        const w = shape.rect.x2 - shape.rect.x1;
        const h = shape.rect.y2 - shape.rect.y1;
        ctx.rect(shape.rect.x1, -shape.rect.y2, w, h);
      } else {
        const pts = shape.polygon.points;
        const first = pts[0];
        if (first) {
          ctx.moveTo(first.x, -first.y);
          for (let i = 1; i < pts.length; i++) {
            const pt = pts[i];
            if (pt) ctx.lineTo(pt.x, -pt.y);
          }
          ctx.closePath();
        }
      }
    }
    ctx.globalAlpha = 0.45;
    ctx.fill();
    ctx.globalAlpha = 0.9;
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  drawInstancesAndPorts(
    ctx,
    cell,
    library,
    viewport,
    size,
    isDark,
    opts.showPinLabels !== false,
    opts.showNetNames !== false,
  );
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

  if (opts.showDrcMarkers !== false && opts.drcMarkers && opts.drcMarkers.length > 0) {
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
  if (opts.cursorWorld) {
    drawCursorCrosshair(ctx, viewport, size, opts.cursorWorld, isDark, cam);
  }
  drawEdgeRulerBars(ctx, viewport, size, viewBounds, tech.lambdaNm, opts.coordUnit, isDark);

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
    if (selected.length === 1 && s.kind === 'rect') {
      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#080a0f';
      ctx.lineWidth = 1.25;
      for (const { pt } of getRectHandlePoints(s.rect)) {
        const hp = worldToScreen(vp, size, pt.x, pt.y);
        ctx.fillRect(hp.x - 4, hp.y - 4, 8, 8);
        ctx.strokeRect(hp.x - 4, hp.y - 4, 8, 8);
      }
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
    }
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
