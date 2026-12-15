/**
 * Canvas 2D overlay helpers: guides, rulers, active draw previews, and edge coordinate bars.
 */

import type { Cell, Library, Point, Rect, TechFile, Transform } from '../core';
import type { LayerId } from '../core/layers';
import { getInstanceWorldBBox, type SnapGuide } from './operations';
import {
  computeAdaptiveGridStep,
  worldToScreen,
  worldToScreenCam,
  type DbuCamera,
  type ScreenSize,
  type Viewport,
} from './viewport';

export interface ActiveDrawPreview {
  readonly kind: 'rect' | 'polygon' | 'path' | 'rubberband' | 'ruler' | 'ghostInstance' | 'move';
  readonly rect?: Rect;
  readonly ghostRects?: readonly Rect[];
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
    const dx = Math.abs(r.b.x - r.a.x);
    const dy = Math.abs(r.b.y - r.a.y);
    const dist = Math.round(Math.hypot(dx, dy));
    ctx.fillText(
      `d=${formatMeasure(dist, unit, lambdaNm)} (Δx=${formatMeasure(dx, unit, lambdaNm)}, Δy=${formatMeasure(dy, unit, lambdaNm)})`,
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
    const wDbu = Math.abs(preview.rect.x2 - preview.rect.x1);
    const hDbu = Math.abs(preview.rect.y2 - preview.rect.y1);
    const dimLabel = `${(wDbu / tech.lambdaNm).toFixed(1)}λ × ${(hDbu / tech.lambdaNm).toFixed(1)}λ (${(wDbu / 1000).toFixed(2)}×${(hDbu / 1000).toFixed(2)}µm)`;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(p2.x + 6, p2.y + 6, Math.max(120, dimLabel.length * 6.5), 18);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '10px ui-monospace, monospace';
    ctx.fillText(dimLabel, p2.x + 10, p2.y + 18);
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
  } else if (preview.kind === 'move' && preview.ghostRects) {
    ctx.strokeStyle = '#38bdf8';
    ctx.fillStyle = 'rgba(56, 189, 248, 0.20)';
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1.5;
    for (const r of preview.ghostRects) {
      const p1 = worldToScreen(vp, size, r.x1, r.y2);
      const p2 = worldToScreen(vp, size, r.x2, r.y1);
      const w = Math.max(2, p2.x - p1.x);
      const h = Math.max(2, p2.y - p1.y);
      ctx.fillRect(p1.x, p1.y, w, h);
      ctx.strokeRect(p1.x, p1.y, w, h);
    }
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

export function drawGrid(
  ctx: CanvasRenderingContext2D,
  vp: Viewport,
  size: ScreenSize,
  bounds: Rect,
  baseGridDbu: number,
  isDark: boolean,
  minorColor?: string,
  majorColor?: string,
): void {
  const { minorDbu, majorDbu } = computeAdaptiveGridStep(vp.scale, baseGridDbu);
  const startX = Math.floor(bounds.x1 / minorDbu) * minorDbu;
  const startY = Math.floor(bounds.y1 / minorDbu) * minorDbu;
  const minor = minorColor ?? (isDark ? '#141923' : 'rgba(100, 116, 139, 0.10)');
  const major = majorColor ?? (isDark ? '#1F2736' : 'rgba(100, 116, 139, 0.24)');
  const axisColor = isDark ? 'rgba(56, 189, 248, 0.28)' : 'rgba(2, 132, 199, 0.35)';
  ctx.save();
  ctx.lineWidth = 1;
  for (let x = startX; x <= bounds.x2; x += minorDbu) {
    const sx = worldToScreen(vp, size, x, 0).x;
    const isMajor = x % majorDbu === 0;
    ctx.strokeStyle = x === 0 ? axisColor : isMajor ? major : minor;
    ctx.beginPath();
    ctx.moveTo(Math.round(sx) + 0.5, 0);
    ctx.lineTo(Math.round(sx) + 0.5, size.height);
    ctx.stroke();
  }
  for (let y = startY; y <= bounds.y2; y += minorDbu) {
    const sy = worldToScreen(vp, size, 0, y).y;
    const isMajor = y % majorDbu === 0;
    ctx.strokeStyle = y === 0 ? axisColor : isMajor ? major : minor;
    ctx.beginPath();
    ctx.moveTo(0, Math.round(sy) + 0.5);
    ctx.lineTo(size.width, Math.round(sy) + 0.5);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawCursorCrosshair(
  ctx: CanvasRenderingContext2D,
  vp: Viewport,
  size: ScreenSize,
  cursorWorld: Point,
  isDark: boolean,
  cam?: DbuCamera,
): void {
  const sp = cam
    ? worldToScreenCam(cam, cursorWorld.x, cursorWorld.y)
    : worldToScreen(vp, size, cursorWorld.x, cursorWorld.y);
  if (sp.x < 0 || sp.x > size.width || sp.y < 0 || sp.y > size.height) return;
  const hx = Math.round(sp.x) + 0.5;
  const hy = Math.round(sp.y) + 0.5;
  ctx.save();
  ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.32)' : 'rgba(2, 132, 199, 0.38)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, hy);
  ctx.lineTo(size.width, hy);
  ctx.moveTo(hx, 0);
  ctx.lineTo(hx, size.height);
  ctx.stroke();

  // Crisp center snap dot aligned exactly at (lambdaX, lambdaY)
  ctx.fillStyle = isDark ? '#38BDF8' : '#0284C7';
  ctx.beginPath();
  ctx.arc(sp.x, sp.y, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawInstancesAndPorts(
  ctx: CanvasRenderingContext2D,
  cell: Cell,
  library: Library,
  vp: Viewport,
  size: ScreenSize,
  isDark: boolean,
  showPinLabels: boolean,
  showNetNames: boolean,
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
  if (showPinLabels) {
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
  }
  if (showNetNames) {
    ctx.fillStyle = isDark ? 'rgba(125, 211, 252, 0.85)' : 'rgba(3, 105, 161, 0.85)';
    ctx.font = '10px ui-monospace, monospace';
    for (const s of cell.shapes) {
      if (!s.netName || s.kind !== 'rect') continue;
      const sp = worldToScreen(vp, size, (s.rect.x1 + s.rect.x2) / 2, (s.rect.y1 + s.rect.y2) / 2);
      ctx.fillText(s.netName, sp.x + 2, sp.y - 2);
    }
  }
  ctx.restore();
}
