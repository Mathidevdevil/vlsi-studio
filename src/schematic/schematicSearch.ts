/**
 * Pure instance and net search helpers for large schematics.
 * Zero React or DOM dependencies.
 */

import type { CustomSymbolDef, SchematicSheet } from './types';
import {
  fitSchBoxCamera,
  getInstanceWorldBox,
  type SchRect,
  type SchScreenSize,
  type SchematicCamera,
} from './viewport';

export interface SchematicSearchMatch {
  readonly id: string;
  readonly kind: 'instance' | 'net';
  readonly label: string;
  readonly detail: string;
  readonly bbox: SchRect;
  readonly instanceId?: string;
  readonly netName?: string;
}

function mergeRect(a: SchRect | null, b: SchRect): SchRect {
  if (!a) return b;
  return {
    x1: Math.min(a.x1, b.x1),
    y1: Math.min(a.y1, b.y1),
    x2: Math.max(a.x2, b.x2),
    y2: Math.max(a.y2, b.y2),
  };
}

export function findSchematicMatches(
  sheet: SchematicSheet | undefined,
  customSymbols: Readonly<Record<string, CustomSymbolDef>>,
  wireNetMap: Readonly<Record<string, string>>,
  query: string,
  limit = 60,
): SchematicSearchMatch[] {
  const q = query.trim().toLowerCase();
  if (!sheet || !q) return [];

  const instMatches: SchematicSearchMatch[] = [];
  for (const inst of sheet.instances) {
    const portName = inst.properties.name ?? '';
    const subName = inst.subcktName ?? '';
    const hit =
      inst.refDes.toLowerCase().includes(q) ||
      portName.toLowerCase().includes(q) ||
      subName.toLowerCase().includes(q);
    if (!hit) continue;
    instMatches.push({
      id: `inst:${inst.id}`,
      kind: 'instance',
      label: portName ? `${inst.refDes} (${portName})` : inst.refDes,
      detail: subName || inst.kind.toUpperCase(),
      bbox: getInstanceWorldBox(inst, customSymbols),
      instanceId: inst.id,
    });
  }

  const netBoxes = new Map<string, SchRect>();
  for (const w of sheet.wires) {
    const netName = wireNetMap[w.id];
    if (!netName || !netName.toLowerCase().includes(q)) continue;
    const wb: SchRect = {
      x1: Math.min(w.x1, w.x2),
      y1: Math.min(w.y1, w.y2),
      x2: Math.max(w.x1, w.x2),
      y2: Math.max(w.y1, w.y2),
    };
    netBoxes.set(netName, mergeRect(netBoxes.get(netName) ?? null, wb));
  }
  for (const lbl of sheet.labels) {
    if (!lbl.name.toLowerCase().includes(q)) continue;
    const lb: SchRect = {
      x1: lbl.x - 20,
      y1: lbl.y - 20,
      x2: lbl.x + Math.max(40, lbl.name.length * 8),
      y2: lbl.y + 20,
    };
    netBoxes.set(lbl.name, mergeRect(netBoxes.get(lbl.name) ?? null, lb));
  }

  const netMatches: SchematicSearchMatch[] = [];
  for (const [netName, bbox] of netBoxes.entries()) {
    netMatches.push({
      id: `net:${netName}`,
      kind: 'net',
      label: netName,
      detail: 'NET',
      bbox,
      netName,
    });
  }

  return [...instMatches, ...netMatches].slice(0, limit);
}

export function focusCameraOnMatch(bbox: SchRect, size: SchScreenSize): SchematicCamera {
  const pad = 120;
  return fitSchBoxCamera(
    { x1: bbox.x1 - pad, y1: bbox.y1 - pad, x2: bbox.x2 + pad, y2: bbox.y2 + pad },
    size,
    0.85,
    1.6,
  );
}
