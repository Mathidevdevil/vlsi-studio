/**
 * Schematic symbol pin geometry and coordinate transformation helpers.
 * Snap grid = 20 schematic units. Zero DOM or React dependencies.
 */

import type {
  CustomSymbolDef,
  SchematicInstance,
  SchematicSheet,
  SymbolKind,
  SymbolPinDef,
} from './types';

export const SCHEMATIC_GRID = 20;

export function pointKey(x: number, y: number): string {
  return `${Math.round(x)},${Math.round(y)}`;
}

export function pointOnWire(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): boolean {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);
  if (px < minX || px > maxX || py < minY || py > maxY) return false;
  if (x1 === x2) return px === x1;
  if (y1 === y2) return py === y1;
  return Math.abs((py - y1) * (x2 - x1) - (px - x1) * (y2 - y1)) < 1e-6;
}

/** Computes schematic wire junction dot coordinates (points with >= 3 incident connections). */
export function computeWireJunctions(sheet: SchematicSheet): Array<{ x: number; y: number }> {
  const counts = new Map<string, { x: number; y: number; deg: number }>();
  const bump = (x: number, y: number, amt = 1) => {
    const k = pointKey(x, y);
    const cur = counts.get(k) ?? { x, y, deg: 0 };
    cur.deg += amt;
    counts.set(k, cur);
  };

  for (const w of sheet.wires) {
    bump(w.x1, w.y1, 1);
    bump(w.x2, w.y2, 1);
  }
  for (const w of sheet.wires) {
    for (const other of sheet.wires) {
      if (w.id === other.id) continue;
      for (const pt of [
        { x: w.x1, y: w.y1 },
        { x: w.x2, y: w.y2 },
      ]) {
        const isEndpointOfOther =
          (pt.x === other.x1 && pt.y === other.y1) || (pt.x === other.x2 && pt.y === other.y2);
        if (!isEndpointOfOther && pointOnWire(pt.x, pt.y, other.x1, other.y1, other.x2, other.y2)) {
          bump(pt.x, pt.y, 2);
        }
      }
    }
  }

  return Array.from(counts.values())
    .filter((c) => c.deg >= 3)
    .map(({ x, y }) => ({ x, y }));
}

export const SYMBOL_PINS: Readonly<Record<Exclude<SymbolKind, 'subckt'>, readonly SymbolPinDef[]>> =
  {
    nmos: [
      { name: 'D', dx: 20, dy: -40 },
      { name: 'G', dx: -40, dy: 0 },
      { name: 'S', dx: 20, dy: 40 },
      { name: 'B', dx: 40, dy: 0 },
    ],
    pmos: [
      { name: 'S', dx: 20, dy: -40 },
      { name: 'G', dx: -40, dy: 0 },
      { name: 'D', dx: 20, dy: 40 },
      { name: 'B', dx: 40, dy: 0 },
    ],
    res: [
      { name: 'P', dx: 0, dy: -40 },
      { name: 'N', dx: 0, dy: 40 },
    ],
    cap: [
      { name: 'P', dx: 0, dy: -40 },
      { name: 'N', dx: 0, dy: 40 },
    ],
    ind: [
      { name: 'P', dx: 0, dy: -40 },
      { name: 'N', dx: 0, dy: 40 },
    ],
    diode: [
      { name: 'A', dx: 0, dy: -40 },
      { name: 'K', dx: 0, dy: 40 },
    ],
    vsrc: [
      { name: 'P', dx: 0, dy: -40 },
      { name: 'N', dx: 0, dy: 40 },
    ],
    isrc: [
      { name: 'P', dx: 0, dy: -40 },
      { name: 'N', dx: 0, dy: 40 },
    ],
    gnd: [{ name: 'GND', dx: 0, dy: -20 }],
    vdd: [{ name: 'VDD', dx: 0, dy: 20 }],
    port: [{ name: 'PIN', dx: 40, dy: 0 }],
  };

export function transformSymbolPoint(
  inst: Pick<SchematicInstance, 'x' | 'y' | 'rotation' | 'mirrorX'>,
  dx: number,
  dy: number,
): { x: number; y: number } {
  const my = inst.mirrorX ? -dy : dy;
  let rx = dx;
  let ry = my;
  switch (inst.rotation) {
    case 90:
      rx = -my;
      ry = dx;
      break;
    case 180:
      rx = -dx;
      ry = -my;
      break;
    case 270:
      rx = my;
      ry = -dx;
      break;
  }
  return { x: inst.x + rx, y: inst.y + ry };
}

export function getInstanceWorldPins(
  inst: SchematicInstance,
  customSymbols: Readonly<Record<string, CustomSymbolDef>> = {},
): Array<{ name: string; x: number; y: number }> {
  const basePins =
    inst.kind === 'subckt'
      ? (customSymbols[inst.subcktName ?? '']?.pins ?? [])
      : SYMBOL_PINS[inst.kind];
  return basePins.map((p) => {
    const pt = transformSymbolPoint(inst, p.dx, p.dy);
    return { name: p.name, x: pt.x, y: pt.y };
  });
}

export function defaultPropertiesForKind(kind: SymbolKind): Record<string, string> {
  switch (kind) {
    case 'nmos':
      return { model: 'nmos_180', W: '0.8u', L: '0.18u' };
    case 'pmos':
      return { model: 'pmos_180', W: '1.0u', L: '0.18u' };
    case 'res':
      return { value: '1k' };
    case 'cap':
      return { value: '50f' };
    case 'ind':
      return { value: '1u' };
    case 'diode':
      return { model: 'D1N4148' };
    case 'vsrc':
      return { dc: '1.8', ac: '0' };
    case 'isrc':
      return { dc: '100u', ac: '0' };
    case 'port':
      return { name: 'A', direction: 'input' };
    case 'gnd':
    case 'vdd':
    case 'subckt':
      return {};
  }
}
