/**
 * Canvas 2D overlay helpers: guides, rulers, active draw previews, and edge coordinate bars.
 */

import type { Library, Point, Rect, TechFile, Transform } from '../core';
import type { LayerId } from '../core/layers';
import { getInstanceWorldBBox, type SnapGuide } from './operations';
import { computeAdaptiveGridStep, worldToScreen, type ScreenSize, type Viewport } from './viewport';

export interface ActiveDrawPreview {
  readonly kind: 'rect' | 'polygon' | 'path' | 'rubberband' | 'ruler' | 'ghostInstance';
  readonly rect?: Rect;
  readonly points?: readonly Point[];
  readonly layer?: LayerId;
  readonly pathWidthDbu?: number;
  readonly crossingMode?: boolean;
  readonly ghostCellName?: string;
  readonly ghostTransform?: Transform;
}

export interface RulerLine {
  readonly id: string;
  readonly a: Point;
  readonly b: Point;
}

export interface OverlayMarker {
  readonly rect: Rect;
  readonly color: string;
  readonly label?: string;
}

function formatMeasure(dbu: number, unit: 'um' | 'lambda', lambdaNm: number): string {
  return unit === 'lambda' ? `${(dbu / lambdaNm).toFixed(2)}λ` : `${(dbu / 1000).toFixed(3)}µm`;
}

export function drawGuides(
  ctx: CanvasRenderingContext2D,
  vp: Viewport,
  size: ScreenSize,
  guides: readonly SnapGuide[],
): void {
  if (guides.length === 0) return;
  ctx.save();
  ctx.strokeStyle = '#22d3ee';
  ctx.lineWidth = 1;
  ctx.setLineDash([5, 4]);
  for (const g of guides) {
    ctx.beginPath();
    if (g.axis === 'x') {
      const sx = worldToScreen(vp, size, g.value, 0).x;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, size.height);
    } else {
      const sy = worldToScreen(vp, size, 0, g.value).y;
      ctx.moveTo(0, sy);
      ctx.lineTo(size.width, sy);
    }
    ctx.stroke();
  }
  ctx.restore();
}

export function drawRulers(
  ctx: CanvasRenderingContext2D,
  vp: Viewport,
  size: ScreenSize,
  rulers: readonly RulerLine[],
  unit: 'um' | 'lambda',
  lambdaNm: number,
): void {
  if (rulers.length === 0) return;
  ctx.save();
  ctx.strokeStyle = '#fb7185';
  ctx.fillStyle = '#fb7185';
  ctx.font = '11px ui-monospace, monospace';
  ctx.lineWidth = 1.5;
  for (const r of rulers) {
    const p1 = worldToScreen(vp, size, r.a.x, r.a.y);
    const p2 = worldToScreen(vp, size, r.b.x, r.b.y);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
    const dist = Math.round(Math.hypot(r.b.x - r.a.x, r.b.y - r.a.y));
    ctx.fillText(
      `d=${formatMeasure(dist, unit, lambdaNm)}`,
      (p1.x + p2.x) / 2 + 6,
      (p1.y + p2.y) / 2 - 6,
    );
  }
  ctx.restore();
}

export function drawPreview(
  ctx: CanvasRenderingContext2D,
  preview: ActiveDrawPreview,
  library: Library,
  tech: TechFile,
  vp: Viewport,
  size: ScreenSize,
  unit: 'um' | 'lambda',
): void {
  ctx.save();
  if (preview.kind === 'rubberband' && preview.rect) {
    const p1 = worldToScreen(vp, size, preview.rect.x1, preview.rect.y2);
    const p2 = worldToScreen(vp, size, preview.rect.x2, preview.rect.y1);
    ctx.strokeStyle = preview.crossingMode ? '#22c55e' : '#3b82f6';
    ctx.fillStyle = preview.crossingMode ? 'rgba(34, 197, 94, 0.14)' : 'rgba(59, 130, 246, 0.14)';
    if (preview.crossingMode) ctx.setLineDash([5, 4]);
    ctx.fillRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
    ctx.strokeRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
  } else if (preview.kind === 'rect' && preview.rect && preview.layer) {
    const color = tech.layers[preview.layer].color;
    const p1 = worldToScreen(vp, size, preview.rect.x1, preview.rect.y2);
    const p2 = worldToScreen(vp, size, preview.rect.x2, preview.rect.y1);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.35;
    ctx.fillRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
    ctx.globalAlpha = 1;
    ctx.strokeRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
  } else if (
    (preview.kind === 'polygon' || preview.kind === 'path') &&
    preview.points &&
    preview.layer
  ) {
    const color = tech.layers[preview.layer].color;
    ctx.strokeStyle = color;
    ctx.lineWidth =
      preview.kind === 'path' && preview.pathWidthDbu
        ? Math.max(2, preview.pathWidthDbu * vp.scale)
        : 2;
    ctx.beginPath();
    preview.points.forEach((pt, idx) => {
      const sp = worldToScreen(vp, size, pt.x, pt.y);
      if (idx === 0) ctx.moveTo(sp.x, sp.y);
      else ctx.lineTo(sp.x, sp.y);
    });
    ctx.stroke();
  } else if (preview.kind === 'ruler' && preview.points && preview.points.length >= 2) {
    const a = preview.points[0];
    const b = preview.points[1];
    if (a && b) drawRulers(ctx, vp, size, [{ id: 'preview', a, b }], unit, tech.lambdaNm);
  } else if (preview.kind === 'ghostInstance' && preview.ghostCellName && preview.ghostTransform) {
    const bbox = getInstanceWorldBBox(
      { id: 'ghost', cellName: preview.ghostCellName, transform: preview.ghostTransform },
      library,
    );
    if (bbox) {
      const p1 = worldToScreen(vp, size, bbox.x1, bbox.y2);
      const p2 = worldToScreen(vp, size, bbox.x2, bbox.y1);
      ctx.strokeStyle = '#38bdf8';
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
      ctx.fillStyle = '#38bdf8';
      ctx.font = '11px ui-monospace, monospace';
      ctx.fillText(`Place ${preview.ghostCellName}`, p1.x + 4, p1.y + 14);
    }
  }
  ctx.restore();
}

export function drawEdgeRulerBars(
  ctx: CanvasRenderingContext2D,
  vp: Viewport,
  size: ScreenSize,
  bounds: Rect,
  lambdaNm: number,
  unit: 'um' | 'lambda',
  isDark: boolean,
): void {
  const { majorDbu } = computeAdaptiveGridStep(vp.scale, 10);
  ctx.save();
  ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.85)' : 'rgba(241, 245, 249, 0.9)';
  ctx.fillRect(0, 0, size.width, 18);
  ctx.fillRect(0, 18, 42, size.height - 18);
  ctx.fillStyle = isDark ? '#94a3b8' : '#475569';
  ctx.font = '10px ui-monospace, monospace';

  const startX = Math.floor(bounds.x1 / majorDbu) * majorDbu;
  for (let x = startX; x <= bounds.x2; x += majorDbu) {
    const sx = worldToScreen(vp, size, x, 0).x;
    if (sx < 44 || sx > size.width - 20) continue;
    ctx.fillText(formatMeasure(x, unit, lambdaNm), sx + 2, 12);
  }
  const startY = Math.floor(bounds.y1 / majorDbu) * majorDbu;
  for (let y = startY; y <= bounds.y2; y += majorDbu) {
    const sy = worldToScreen(vp, size, 0, y).y;
    if (sy < 28 || sy > size.height - 10) continue;
    ctx.fillText(formatMeasure(y, unit, lambdaNm), 3, sy + 3);
  }
  ctx.restore();
}
