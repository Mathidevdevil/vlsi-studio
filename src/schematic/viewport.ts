/**
 * Pure schematic coordinate math, camera fitting, hit-testing, and box selection.
 * Zero DOM or React dependencies.
 */

import { SCHEMATIC_GRID, getInstanceWorldPins, transformSymbolPoint } from './symbols';
import type { CustomSymbolDef, SchematicInstance, SchematicSheet } from './types';

export const SCH_MIN_ZOOM = 0.02;
export const SCH_MAX_ZOOM = 8.0;
export const SCH_LOD_DETAIL_ZOOM = 0.35;

export interface SchematicCamera {
  readonly panX: number;
  readonly panY: number;
  readonly zoom: number;
}

export interface SchScreenSize {
  readonly width: number;
  readonly height: number;
}

export interface SchRect {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

export interface SnappedSchPin {
  readonly x: number;
  readonly y: number;
  readonly instId: string;
  readonly refDes: string;
  readonly pinName: string;
}

export interface SampledSchPoint {
  readonly cssX: number;
  readonly cssY: number;
  readonly rawX: number;
  readonly rawY: number;
  readonly x: number;
  readonly y: number;
  readonly snappedPin?: SnappedSchPin | null;
}

export interface SchHitResult {
  readonly kind: 'instance' | 'label' | 'wire';
  readonly id: string;
}

function cleanZero(n: number): number {
  return n === 0 ? 0 : n;
}

export function schWorldToScreen(
  cam: SchematicCamera,
  wx: number,
  wy: number,
): { readonly x: number; readonly y: number } {
  return {
    x: wx * cam.zoom + cam.panX,
    y: wy * cam.zoom + cam.panY,
  };
}

export function schScreenToWorld(
  cam: SchematicCamera,
  cssX: number,
  cssY: number,
  grid = SCHEMATIC_GRID,
): Omit<SampledSchPoint, 'cssX' | 'cssY' | 'snappedPin'> {
  const safeZoom = cam.zoom > 0 ? cam.zoom : 1;
  const rawX = (cssX - cam.panX) / safeZoom;
  const rawY = (cssY - cam.panY) / safeZoom;
  return {
    rawX,
    rawY,
    x: cleanZero(Math.round(rawX / grid) * grid),
    y: cleanZero(Math.round(rawY / grid) * grid),
  };
}

export function findNearestSchematicPin(
  sheet: SchematicSheet | undefined,
  customSymbols: Readonly<Record<string, CustomSymbolDef>>,
  rawX: number,
  rawY: number,
  tolPx = 12,
  zoom = 1,
  excludeInstanceIds: ReadonlySet<string> = new Set(),
): SnappedSchPin | null {
  if (!sheet) return null;
  const tolWorld = tolPx / Math.max(SCH_MIN_ZOOM, zoom);
  let best: SnappedSchPin | null = null;
  let bestDistSq = tolWorld * tolWorld;
  for (const inst of sheet.instances) {
    if (excludeInstanceIds.has(inst.id)) continue;
    for (const pin of getInstanceWorldPins(inst, customSymbols)) {
      const dx = rawX - pin.x;
      const dy = rawY - pin.y;
      const d2 = dx * dx + dy * dy;
      if (d2 <= bestDistSq) {
        bestDistSq = d2;
        best = {
          x: cleanZero(pin.x),
          y: cleanZero(pin.y),
          instId: inst.id,
          refDes: inst.refDes,
          pinName: pin.name,
        };
      }
    }
  }
  return best;
}

export function snapSchematicPoint(
  sheet: SchematicSheet | undefined,
  customSymbols: Readonly<Record<string, CustomSymbolDef>>,
  cam: SchematicCamera,
  cssX: number,
  cssY: number,
  grid = SCHEMATIC_GRID,
  enablePinSnap = true,
  excludeInstanceIds: ReadonlySet<string> = new Set(),
): SampledSchPoint {
  const base = schScreenToWorld(cam, cssX, cssY, grid);
  const snappedPin = enablePinSnap
    ? findNearestSchematicPin(
        sheet,
        customSymbols,
        base.rawX,
        base.rawY,
        12,
        cam.zoom,
        excludeInstanceIds,
      )
    : null;
  if (snappedPin) {
    return {
      cssX,
      cssY,
      rawX: base.rawX,
      rawY: base.rawY,
      x: snappedPin.x,
      y: snappedPin.y,
      snappedPin,
    };
  }
  return { cssX, cssY, ...base, snappedPin: null };
}

export function zoomSchematicCameraAt(
  cam: SchematicCamera,
  cssX: number,
  cssY: number,
  factor: number,
  minZoom = SCH_MIN_ZOOM,
  maxZoom = SCH_MAX_ZOOM,
): SchematicCamera {
  const safeCamZoom = cam.zoom > 0 ? cam.zoom : 1;
  const nextZoom = Math.min(maxZoom, Math.max(minZoom, safeCamZoom * factor));
  const ratio = nextZoom / safeCamZoom;
  return {
    panX: cssX - (cssX - cam.panX) * ratio,
    panY: cssY - (cssY - cam.panY) * ratio,
    zoom: nextZoom,
  };
}

export function normalizeSchRect(x1: number, y1: number, x2: number, y2: number): SchRect {
  return {
    x1: Math.min(x1, x2),
    y1: Math.min(y1, y2),
    x2: Math.max(x1, x2),
    y2: Math.max(y1, y2),
  };
}

export function getInstanceWorldBox(
  inst: SchematicInstance,
  customSymbols: Readonly<Record<string, CustomSymbolDef>> = {},
): SchRect {
  let local: SchRect =
    inst.kind === 'port'
      ? { x1: -34, y1: -16, x2: 42, y2: 16 }
      : inst.kind === 'gnd'
        ? { x1: -18, y1: -22, x2: 18, y2: 18 }
        : inst.kind === 'vdd'
          ? { x1: -16, y1: -22, x2: 16, y2: 22 }
          : { x1: -40, y1: -40, x2: 40, y2: 40 };

  if (inst.kind === 'subckt') {
    const sym = customSymbols[inst.subcktName ?? ''];
    if (sym && sym.pins.length > 0) {
      let lx1 = -36;
      let ly1 = -36;
      let lx2 = 36;
      let ly2 = 36;
      for (const p of sym.pins) {
        lx1 = Math.min(lx1, p.dx - 10);
        ly1 = Math.min(ly1, p.dy - 10);
        lx2 = Math.max(lx2, p.dx + 10);
        ly2 = Math.max(ly2, p.dy + 10);
      }
      local = { x1: lx1, y1: ly1, x2: lx2, y2: ly2 };
    }
  }

  const corners = [
    transformSymbolPoint(inst, local.x1, local.y1),
    transformSymbolPoint(inst, local.x2, local.y1),
    transformSymbolPoint(inst, local.x2, local.y2),
    transformSymbolPoint(inst, local.x1, local.y2),
  ];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const c of corners) {
    minX = Math.min(minX, c.x);
    minY = Math.min(minY, c.y);
    maxX = Math.max(maxX, c.x);
    maxY = Math.max(maxY, c.y);
  }
  return { x1: minX, y1: minY, x2: maxX, y2: maxY };
}

export function getSheetBoundingBox(
  sheet: SchematicSheet | undefined,
  customSymbols: Readonly<Record<string, CustomSymbolDef>> = {},
): SchRect | null {
  if (
    !sheet ||
    (sheet.instances.length === 0 && sheet.wires.length === 0 && sheet.labels.length === 0)
  ) {
    return null;
  }
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  for (const inst of sheet.instances) {
    const b = getInstanceWorldBox(inst, customSymbols);
    x1 = Math.min(x1, b.x1);
    y1 = Math.min(y1, b.y1);
    x2 = Math.max(x2, b.x2);
    y2 = Math.max(y2, b.y2);
  }
  for (const w of sheet.wires) {
    x1 = Math.min(x1, w.x1, w.x2);
    y1 = Math.min(y1, w.y1, w.y2);
    x2 = Math.max(x2, w.x1, w.x2);
    y2 = Math.max(y2, w.y1, w.y2);
  }
  for (const lbl of sheet.labels) {
    x1 = Math.min(x1, lbl.x);
    y1 = Math.min(y1, lbl.y - 16);
    x2 = Math.max(x2, lbl.x + Math.max(24, lbl.name.length * 8));
    y2 = Math.max(y2, lbl.y + 4);
  }
  return { x1, y1, x2, y2 };
}

export function fitSchBoxCamera(
  bbox: SchRect | null,
  size: SchScreenSize,
  fillRatio = 0.92,
  maxZoom = SCH_MAX_ZOOM,
): SchematicCamera {
  if (!bbox || size.width <= 1 || size.height <= 1) {
    return { panX: size.width / 2, panY: size.height / 2, zoom: 1 };
  }
  const bw = Math.max(40, bbox.x2 - bbox.x1);
  const bh = Math.max(40, bbox.y2 - bbox.y1);
  const rawZoom = Math.min(size.width / bw, size.height / bh) * fillRatio;
  const zoom = Math.max(SCH_MIN_ZOOM, Math.min(maxZoom, rawZoom));
  const cx = (bbox.x1 + bbox.x2) / 2;
  const cy = (bbox.y1 + bbox.y2) / 2;
  return {
    panX: size.width / 2 - cx * zoom,
    panY: size.height / 2 - cy * zoom,
    zoom,
  };
}

export function fitSchematicCamera(
  sheet: SchematicSheet | undefined,
  size: SchScreenSize,
  customSymbols: Readonly<Record<string, CustomSymbolDef>> = {},
): SchematicCamera {
  return fitSchBoxCamera(getSheetBoundingBox(sheet, customSymbols), size, 0.92, 2.0);
}

function pointToSegmentDistSq(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return (px - x1) * (px - x1) + (py - y1) * (py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return (px - projX) * (px - projX) + (py - projY) * (py - projY);
}

export function hitTestSchematic(
  sheet: SchematicSheet,
  customSymbols: Readonly<Record<string, CustomSymbolDef>>,
  rawX: number,
  rawY: number,
  tolPx = 12,
  zoom = 1,
): SchHitResult | null {
  const tol = tolPx / Math.max(SCH_MIN_ZOOM, zoom);

  for (let i = sheet.instances.length - 1; i >= 0; i--) {
    const inst = sheet.instances[i];
    if (!inst) continue;
    const b = getInstanceWorldBox(inst, customSymbols);
    if (rawX >= b.x1 - tol && rawX <= b.x2 + tol && rawY >= b.y1 - tol && rawY <= b.y2 + tol) {
      return { kind: 'instance', id: inst.id };
    }
  }

  for (let i = sheet.labels.length - 1; i >= 0; i--) {
    const lbl = sheet.labels[i];
    if (!lbl) continue;
    const width = Math.max(24, lbl.name.length * 8);
    if (
      rawX >= lbl.x - tol &&
      rawX <= lbl.x + width + tol &&
      rawY >= lbl.y - 16 - tol &&
      rawY <= lbl.y + 4 + tol
    ) {
      return { kind: 'label', id: lbl.id };
    }
  }

  const tolSq = tol * tol;
  for (let i = sheet.wires.length - 1; i >= 0; i--) {
    const w = sheet.wires[i];
    if (!w) continue;
    if (pointToSegmentDistSq(rawX, rawY, w.x1, w.y1, w.x2, w.y2) <= tolSq) {
      return { kind: 'wire', id: w.id };
    }
  }
  return null;
}

export function selectSchematicByBox(sheet: SchematicSheet, box: SchRect): string[] {
  const norm = normalizeSchRect(box.x1, box.y1, box.x2, box.y2);
  const hits: string[] = [];
  for (const inst of sheet.instances) {
    const b = getInstanceWorldBox(inst);
    if (b.x2 >= norm.x1 && b.x1 <= norm.x2 && b.y2 >= norm.y1 && b.y1 <= norm.y2) {
      hits.push(inst.id);
    }
  }
  for (const w of sheet.wires) {
    const wb = normalizeSchRect(w.x1, w.y1, w.x2, w.y2);
    if (wb.x2 >= norm.x1 && wb.x1 <= norm.x2 && wb.y2 >= norm.y1 && wb.y1 <= norm.y2) {
      hits.push(w.id);
    }
  }
  for (const lbl of sheet.labels) {
    if (lbl.x >= norm.x1 && lbl.x <= norm.x2 && lbl.y >= norm.y1 && lbl.y <= norm.y2) {
      hits.push(lbl.id);
    }
  }
  return hits;
}
