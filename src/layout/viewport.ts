/**
 * Pure 2D viewport math: world (DBU) <-> screen (CSS px) transforms and adaptive grid spacing.
 * Zero DOM dependencies.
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

export interface ScreenSize {
  readonly width: number;
  readonly height: number;
}

export const DEFAULT_VIEWPORT: Viewport = {
  centerX: 1500,
  centerY: 2300,
  scale: 0.08,
};

export function worldToScreen(
  vp: Viewport,
  size: ScreenSize,
  wx: number,
  wy: number,
): { x: number; y: number } {
  return {
    x: size.width / 2 + (wx - vp.centerX) * vp.scale,
    // Y-axis points UP in IC layout, DOWN on HTML5 Canvas
    y: size.height / 2 - (wy - vp.centerY) * vp.scale,
  };
}

export function screenToWorld(vp: Viewport, size: ScreenSize, sx: number, sy: number): Point {
  return {
    x: Math.round(vp.centerX + (sx - size.width / 2) / vp.scale),
    y: Math.round(vp.centerY - (sy - size.height / 2) / vp.scale),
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

export function zoomAtScreenPoint(
  vp: Viewport,
  size: ScreenSize,
  sx: number,
  sy: number,
  factor: number,
  minScale = 0.0005,
  maxScale = 4,
): Viewport {
  const nextScale = Math.max(minScale, Math.min(maxScale, vp.scale * factor));
  const worldBefore = {
    x: vp.centerX + (sx - size.width / 2) / vp.scale,
    y: vp.centerY - (sy - size.height / 2) / vp.scale,
  };
  return {
    scale: nextScale,
    centerX: worldBefore.x - (sx - size.width / 2) / nextScale,
    centerY: worldBefore.y + (sy - size.height / 2) / nextScale,
  };
}

export function fitBoundsViewport(bounds: Rect | null, size: ScreenSize, paddingPx = 48): Viewport {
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
