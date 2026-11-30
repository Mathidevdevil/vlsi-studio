import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TECH,
  createDefaultLibrary,
  createEmptyCell,
  makeRect,
  type Library,
  type Shape,
} from '../src/core';
import { runDrc } from '../src/drc/engine';

function libWithShapes(shapes: Shape[]): Library {
  return {
    name: 'Fixture',
    techName: DEFAULT_TECH.name,
    topCellName: 'TEST',
    cells: {
      TEST: {
        ...createEmptyCell('TEST'),
        shapes,
      },
    },
  };
}

describe('DRC Engine (Phase 3)', () => {
  it('verifies all built-in standard cells and TOP are 100% DRC clean', () => {
    const lib = createDefaultLibrary();
    for (const cellName of ['INV', 'NAND2', 'NOR2', 'TGATE', 'TOP']) {
      const res = runDrc(lib, cellName, DEFAULT_TECH);
      expect(res.violations, `Violations in ${cellName}`).toEqual([]);
    }
  });

  it('catches and passes every DRC rule type', () => {
    // 1. minWidth (M1.W.1 = 230)
    expect(
      runDrc(
        libWithShapes([
          { id: 'm1', kind: 'rect', layer: 'metal1', rect: makeRect(0, 0, 150, 1000) },
        ]),
        'TEST',
        DEFAULT_TECH,
      ).byRule['M1.W.1']?.length,
    ).toBeGreaterThan(0);

    // 2. minSpacing (M1.S.1 = 230)
    expect(
      runDrc(
        libWithShapes([
          { id: 'm1', kind: 'rect', layer: 'metal1', rect: makeRect(0, 0, 500, 500) },
          { id: 'm2', kind: 'rect', layer: 'metal1', rect: makeRect(600, 0, 1100, 500) },
        ]),
        'TEST',
        DEFAULT_TECH,
      ).byRule['M1.S.1']?.length,
    ).toBe(1);

    // 3. minArea (M1.A.1 = 105800)
    expect(
      runDrc(
        libWithShapes([
          { id: 'm1', kind: 'rect', layer: 'metal1', rect: makeRect(0, 0, 250, 250) },
        ]),
        'TEST',
        DEFAULT_TECH,
      ).byRule['M1.A.1']?.length,
    ).toBe(1);

    // 4. exactSize (CO.W.1 = 220)
    expect(
      runDrc(
        libWithShapes([
          { id: 'm1', kind: 'rect', layer: 'metal1', rect: makeRect(0, 0, 500, 500) },
          { id: 'co', kind: 'rect', layer: 'contact', rect: makeRect(100, 100, 300, 320) },
        ]),
        'TEST',
        DEFAULT_TECH,
      ).byRule['CO.W.1']?.length,
    ).toBe(1);

    // 5. enclosure (M1.E.CO = 90)
    expect(
      runDrc(
        libWithShapes([
          { id: 'm1', kind: 'rect', layer: 'metal1', rect: makeRect(0, 0, 400, 400) },
          { id: 'co', kind: 'rect', layer: 'contact', rect: makeRect(20, 100, 240, 320) },
        ]),
        'TEST',
        DEFAULT_TECH,
      ).byRule['M1.E.CO']?.length,
    ).toBe(1);

    // 6. forbiddenOverlap (DF.O.1: ndiff/pdiff)
    expect(
      runDrc(
        libWithShapes([
          { id: 'pw', kind: 'rect', layer: 'pwell', rect: makeRect(-500, -500, 1500, 1500) },
          { id: 'nw', kind: 'rect', layer: 'nwell', rect: makeRect(2000, -500, 4000, 1500) },
          { id: 'nd', kind: 'rect', layer: 'ndiff', rect: makeRect(0, 0, 600, 500) },
          { id: 'pd', kind: 'rect', layer: 'pdiff', rect: makeRect(400, 0, 1000, 500) },
        ]),
        'TEST',
        DEFAULT_TECH,
      ).byRule['DF.O.1']?.length,
    ).toBe(1);

    // 7. crossSpacing (PO.S.2: poly to contact = 160)
    expect(
      runDrc(
        libWithShapes([
          { id: 'm1', kind: 'rect', layer: 'metal1', rect: makeRect(0, 0, 500, 500) },
          { id: 'co', kind: 'rect', layer: 'contact', rect: makeRect(100, 100, 320, 320) },
          { id: 'po', kind: 'rect', layer: 'poly', rect: makeRect(400, 0, 600, 600) },
        ]),
        'TEST',
        DEFAULT_TECH,
      ).byRule['PO.S.2']?.length,
    ).toBe(1);

    // 8. extension (PO.X.1: poly endcap over ndiff = 220)
    expect(
      runDrc(
        libWithShapes([
          { id: 'pw', kind: 'rect', layer: 'pwell', rect: makeRect(0, 0, 2000, 2000) },
          { id: 'nd', kind: 'rect', layer: 'ndiff', rect: makeRect(400, 500, 1600, 1300) },
          { id: 'po', kind: 'rect', layer: 'poly', rect: makeRect(900, 450, 1100, 1350) },
        ]),
        'TEST',
        DEFAULT_TECH,
      ).byRule['PO.X.1']?.length,
    ).toBe(1);
  });

  it('handles 20,000 shapes efficiently via spatial indexing', () => {
    const shapes: Shape[] = [];
    for (let i = 0; i < 20000; i++) {
      const col = i % 200;
      const row = Math.floor(i / 200);
      const x = col * 1000;
      const y = row * 1000;
      shapes.push({
        id: `m_${i}`,
        kind: 'rect',
        layer: 'metal1',
        rect: makeRect(x, y, x + 500, y + 500),
      });
    }
    const res = runDrc(libWithShapes(shapes), 'TEST', DEFAULT_TECH);
    expect(res.checkedShapes).toBe(20000);
    expect(res.violations).toEqual([]);
    expect(res.elapsedMs).toBeLessThan(10000);
  });
});
