/**
 * Pure 2D viewport math: world (DBU) <-> screen (CSS px) transforms,
 * zoom/pan, fit-to-bbox, wheel normalization, and integer DBU snapping.
 * Zero DOM or React dependencies.
 */

import type { Point, Rect } from '../core';

export interface Viewport {
  /** World X coordinate (DBU) at canvas center. */
  readonly centerX: number;
  /** World Y coordinate (DBU) at canvas center. */
  readonly centerY: number;
  /** Scale in screen CSS pixels per DBU (nm). */
  readonly scale: number;
}

export interface DbuCamera {
  readonly panX: number;
  readonly panY: number;
  readonly zoom: number;
}

export interface ScreenSize {
  readonly width: number;
  readonly height: number;
}

export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

export interface SnapCandidates {
  readonly xEdges: readonly number[];
  readonly yEdges: readonly number[];
  readonly corners: readonly Point[];
}

export type SnapKind = 'corner' | 'edge' | 'grid';

export interface SnapGuide {
  readonly axis: 'x' | 'y';
  readonly value: number;
}

export interface ViewportSnapResult {
  readonly point: Point;
  readonly guides: readonly SnapGuide[];
  readonly snapKind: SnapKind;
}

export const DEFAULT_VIEWPORT: Viewport = {
  centerX: 1500,
  centerY: 2300,
  scale: 0.08,
};

function cleanZero(n: number): number {
  return n === 0 ? 0 : n;
}

export function roundToGridDbu(value: number, gridDbu: number): number {
  if (gridDbu <= 1) return cleanZero(Math.round(value));
  return cleanZero(Math.round(value / gridDbu) * gridDbu);
}

export function hitToleranceDbu(tolerancePx: number, scale: number, minDbu = 8): number {
  if (scale <= 0) return minDbu;
  return Math.max(minDbu, Math.round(tolerancePx / scale));
}

export function worldToScreen(vp: Viewport, size: ScreenSize, wx: number, wy: number): ScreenPoint {
  return {
    x: size.width / 2 + (wx - vp.centerX) * vp.scale,
    // Y-axis points UP in IC layout, DOWN on HTML5 Canvas
    y: size.height / 2 - (wy - vp.centerY) * vp.scale,
  };
}

export function screenToWorld(vp: Viewport, size: ScreenSize, sx: number, sy: number): Point {
  return {
    x: cleanZero(Math.round(vp.centerX + (sx - size.width / 2) / vp.scale)),
    y: cleanZero(Math.round(vp.centerY - (sy - size.height / 2) / vp.scale)),
  };
}

export function viewportToDbuCamera(vp: Viewport, size: ScreenSize): DbuCamera {
  return {
    panX: size.width / 2 - vp.centerX * vp.scale,
    panY: size.height / 2 + vp.centerY * vp.scale,
    zoom: vp.scale,
  };
}

export function dbuCameraToViewport(cam: DbuCamera, size: ScreenSize): Viewport {
  return {
    centerX: (size.width / 2 - cam.panX) / cam.zoom,
    centerY: (cam.panY - size.height / 2) / cam.zoom,
    scale: cam.zoom,
  };
}

export function worldToScreenCam(cam: DbuCamera, wx: number, wy: number): ScreenPoint {
  return {
    x: wx * cam.zoom + cam.panX,
    y: -wy * cam.zoom + cam.panY,
  };
}

export function screenToWorldCam(
  cam: DbuCamera,
  cssX: number,
  cssY: number,
): { readonly rawX: number; readonly rawY: number; readonly x: number; readonly y: number } {
  const rawX = (cssX - cam.panX) / cam.zoom;
  const rawY = -(cssY - cam.panY) / cam.zoom;
  return {
    rawX,
    rawY,
    x: cleanZero(Math.round(rawX)),
    y: cleanZero(Math.round(rawY)),
  };
}

export function zoomDbuCameraAt(
  cam: DbuCamera,
  cssX: number,
  cssY: number,
  factor: number,
  minZoom = 0.0005,
  maxZoom = 4,
): DbuCamera {
  const nextZoom = Math.min(maxZoom, Math.max(minZoom, cam.zoom * factor));
  const ratio = nextZoom / cam.zoom;
  return {
    panX: cssX - (cssX - cam.panX) * ratio,
    panY: cssY - (cssY - cam.panY) * ratio,
    zoom: nextZoom,
  };
}

export function screenToWorldRect(
  vp: Viewport,
  size: ScreenSize,
  sx1: number,
  sy1: number,
  sx2: number,
  sy2: number,
): Rect {
  const p1 = screenToWorld(vp, size, sx1, sy1);
  const p2 = screenToWorld(vp, size, sx2, sy2);
  return {
    x1: Math.min(p1.x, p2.x),
    y1: Math.min(p1.y, p2.y),
    x2: Math.max(p1.x, p2.x),
    y2: Math.max(p1.y, p2.y),
  };
}

export function pan(vp: Viewport, dxPx: number, dyPx: number): Viewport {
  if (vp.scale <= 0) return vp;
  return {
    scale: vp.scale,
    centerX: vp.centerX - dxPx / vp.scale,
    centerY: vp.centerY + dyPx / vp.scale,
  };
}

export function zoomAt(
  vp: Viewport,
  size: ScreenSize,
  cursor: ScreenPoint,
  factor: number,
  minScale = 0.0005,
  maxScale = 4,
): Viewport {
  const nextScale = Math.max(minScale, Math.min(maxScale, vp.scale * factor));
  const worldBeforeX = vp.centerX + (cursor.x - size.width / 2) / vp.scale;
  const worldBeforeY = vp.centerY - (cursor.y - size.height / 2) / vp.scale;
  return {
    scale: nextScale,
    centerX: worldBeforeX - (cursor.x - size.width / 2) / nextScale,
    centerY: worldBeforeY + (cursor.y - size.height / 2) / nextScale,
  };
}

export function zoomAtScreenPoint(
  vp: Viewport,
  size: ScreenSize,
  sx: number,
  sy: number,
  factor: number,
  minScale = 0.0005,
  maxScale = 4,
): Viewport {
  return zoomAt(vp, size, { x: sx, y: sy }, factor, minScale, maxScale);
}

export function fitToBBox(bounds: Rect | null, size: ScreenSize, paddingPx = 48): Viewport {
  if (!bounds || size.width <= paddingPx * 2 || size.height <= paddingPx * 2) {
    return DEFAULT_VIEWPORT;
  }
  const bw = Math.max(100, bounds.x2 - bounds.x1);
  const bh = Math.max(100, bounds.y2 - bounds.y1);
  const scaleX = (size.width - paddingPx * 2) / bw;
  const scaleY = (size.height - paddingPx * 2) / bh;
  const scale = Math.max(0.001, Math.min(2, Math.min(scaleX, scaleY)));
  return {
    centerX: (bounds.x1 + bounds.x2) / 2,
    centerY: (bounds.y1 + bounds.y2) / 2,
    scale,
  };
}

export const fitBoundsViewport = fitToBBox;

/** Snaps worldPoint to nearest corner, edge(s), or integer grid step using screen-pixel tolerance. */
export function snapPoint(
  worldPoint: Point,
  gridDbu: number,
  candidates: SnapCandidates,
  tolerancePx: number,
  zoomScale: number,
): ViewportSnapResult {
  const tolDbu = zoomScale > 0 ? Math.max(0, tolerancePx / zoomScale) : tolerancePx;

  // Priority 1: nearest corner vertex within screen-pixel tolerance
  let bestCorner: Point | null = null;
  let bestCornerDist = tolDbu;
  for (const c of candidates.corners) {
    const dist = Math.hypot(worldPoint.x - c.x, worldPoint.y - c.y);
    if (dist <= bestCornerDist) {
      bestCornerDist = dist;
      bestCorner = c;
    }
  }
  if (bestCorner) {
    return {
      point: { x: cleanZero(Math.round(bestCorner.x)), y: cleanZero(Math.round(bestCorner.y)) },
      guides: [
        { axis: 'x', value: cleanZero(Math.round(bestCorner.x)) },
        { axis: 'y', value: cleanZero(Math.round(bestCorner.y)) },
      ],
      snapKind: 'corner',
    };
  }

  // Priority 2: nearest X/Y edges independently; Fallback: integer grid round
  let bestX = roundToGridDbu(worldPoint.x, gridDbu);
  let bestDx = tolDbu;
  let snappedX = false;
  for (const tx of candidates.xEdges) {
    const d = Math.abs(worldPoint.x - tx);
    if (d <= bestDx) {
      bestDx = d;
      bestX = cleanZero(Math.round(tx));
      snappedX = true;
    }
  }

  let bestY = roundToGridDbu(worldPoint.y, gridDbu);
  let bestDy = tolDbu;
  let snappedY = false;
  for (const ty of candidates.yEdges) {
    const d = Math.abs(worldPoint.y - ty);
    if (d <= bestDy) {
      bestDy = d;
      bestY = cleanZero(Math.round(ty));
      snappedY = true;
    }
  }

  const guides: SnapGuide[] = [];
  if (snappedX) guides.push({ axis: 'x', value: bestX });
  if (snappedY) guides.push({ axis: 'y', value: bestY });
  return {
    point: { x: bestX, y: bestY },
    guides,
    snapKind: snappedX || snappedY ? 'edge' : 'grid',
  };
}

/** Normalizes wheel delta across pixel/line/page modes and trackpad pinch into a zoom multiplier. */
export function wheelZoomFactor(deltaY: number, deltaMode: number, ctrlKey: boolean): number {
  const lineScale = deltaMode === 1 ? 16 : deltaMode === 2 ? 300 : 1;
  const pxDelta = deltaY * lineScale;
  const clamped = Math.max(-180, Math.min(180, pxDelta));
  const sensitivity = ctrlKey ? 0.0085 : 0.0022;
  return Math.exp(-clamped * sensitivity);
}

export function visibleWorldBounds(vp: Viewport, size: ScreenSize): Rect {
  const halfW = size.width / 2 / vp.scale;
  const halfH = size.height / 2 / vp.scale;
  return {
    x1: Math.floor(vp.centerX - halfW),
    y1: Math.floor(vp.centerY - halfH),
    x2: Math.ceil(vp.centerX + halfW),
    y2: Math.ceil(vp.centerY + halfH),
  };
}

/** Picks an adaptive grid step (integer multiple of baseGridDbu) so lines stay >= minPx apart. */
export function computeAdaptiveGridStep(
  scale: number,
  baseGridDbu: number,
  minPx = 14,
): { minorDbu: number; majorDbu: number } {
  const minWorld = minPx / scale;
  const multipliers = [1, 2, 5, 10, 20, 50, 100, 250, 500, 1000, 2500, 5000];
  let minorDbu = baseGridDbu;
  for (const m of multipliers) {
    const candidate = baseGridDbu * m;
    if (candidate >= minWorld) {
      minorDbu = candidate;
      break;
    }
    minorDbu = candidate;
  }
  return { minorDbu, majorDbu: minorDbu * 5 };
}
