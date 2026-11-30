import { describe, expect, it } from 'vitest';
import {
  createEmptyCell,
  detectLibraryCycles,
  wouldCreateCycle,
  type Library,
} from '../src/core/cell';
import { FlattenCache, buildFlattenedShapeIndex, flattenCell } from '../src/core/flatten';
import { SpatialIndex } from '../src/core/spatialIndex';
import { IDENTITY_TRANSFORM, makeRect, makeTransform } from '../src/core/geometry';

function makeTestLibrary(): Library {
  const leaf = {
    ...createEmptyCell('LEAF'),
    shapes: [
      {
        id: 's1',
        kind: 'rect' as const,
        layer: 'metal1' as const,
        rect: makeRect(0, 0, 200, 100),
      },
    ],
    ports: [
      {
        id: 'p1',
        name: 'OUT',
        layer: 'metal1' as const,
        rect: makeRect(0, 0, 200, 100),
        direction: 'output' as const,
      },
    ],
  };

  const mid = {
    ...createEmptyCell('MID'),
    instances: [
      {
        id: 'u_arr',
        cellName: 'LEAF',
        transform: makeTransform(100, 50, 0, false),
        array: { rows: 2, cols: 3, rowPitchDbu: 200, colPitchDbu: 300 },
      },
    ],
  };

  const top = {
    ...createEmptyCell('TOP'),
    instances: [
      {
        id: 'u_mid',
        cellName: 'MID',
        transform: makeTransform(0, 0, 90, false),
      },
    ],
  };

  return {
    name: 'TestLib',
    techName: 'generic-180nm',
    topCellName: 'TOP',
    cells: { LEAF: leaf, MID: mid, TOP: top },
  };
}

describe('Cell model, flattening, caching, and cycle detection', () => {
  it('flattens hierarchical array instances with composed transforms', () => {
    const lib = makeTestLibrary();
    const flat = flattenCell(lib, 'TOP');
    expect(flat.shapes).toHaveLength(6);
    expect(flat.ports).toHaveLength(6);
    expect(flat.shapes[0]?.hierarchyPath).toEqual(['u_mid', 'u_arr[0,0]']);
    expect(flat.shapes[5]?.hierarchyPath).toEqual(['u_mid', 'u_arr[1,2]']);

    // Check spatial index query on flattened shapes
    const index = buildFlattenedShapeIndex(flat);
    expect(index.size).toBe(6);
    const hits = index.search(makeRect(-500, 0, 0, 1000));
    expect(hits.length).toBeGreaterThan(0);
  });

  it('caches flattened cells and invalidates automatically when child revision changes', () => {
    const lib = makeTestLibrary();
    const cache = new FlattenCache();

    const first = flattenCell(lib, 'TOP', cache);
    const second = flattenCell(lib, 'TOP', cache);
    expect(second).toBe(first);

    const leaf = lib.cells.LEAF;
    if (!leaf) throw new Error('Missing LEAF');
    const updatedLeaf = {
      ...leaf,
      revision: leaf.revision + 1,
      shapes: [
        ...leaf.shapes,
        {
          id: 's2',
          kind: 'rect' as const,
          layer: 'poly' as const,
          rect: makeRect(50, 0, 150, 100),
        },
      ],
    };
    const updatedLib: Library = {
      ...lib,
      cells: { ...lib.cells, LEAF: updatedLeaf },
    };

    const third = flattenCell(updatedLib, 'TOP', cache);
    expect(third).not.toBe(first);
    expect(third.shapes).toHaveLength(12);
  });

  it('detects direct and transitive instantiation cycles', () => {
    const lib = makeTestLibrary();
    expect(wouldCreateCycle(lib, 'LEAF', 'LEAF')).toBe(true);
    expect(wouldCreateCycle(lib, 'LEAF', 'TOP')).toBe(true);
    expect(wouldCreateCycle(lib, 'LEAF', 'MID')).toBe(true);
    expect(wouldCreateCycle(lib, 'TOP', 'LEAF')).toBe(false);
    expect(detectLibraryCycles(lib)).toBeNull();

    const leaf = lib.cells.LEAF;
    if (!leaf) throw new Error('Missing LEAF');
    const cyclicLib: Library = {
      ...lib,
      cells: {
        ...lib.cells,
        LEAF: {
          ...leaf,
          instances: [{ id: 'bad', cellName: 'TOP', transform: IDENTITY_TRANSFORM }],
        },
      },
    };
    const cycle = detectLibraryCycles(cyclicLib);
    expect(cycle).not.toBeNull();
    expect(cycle?.[0]).toBe(cycle?.[cycle.length - 1]);
    expect(() => flattenCell(cyclicLib, 'TOP')).toThrow(/Cyclic instantiation/);
  });

  it('supports SpatialIndex insert, search, remove, and clear', () => {
    const idx = new SpatialIndex<string>();
    const e1 = idx.insert(makeRect(0, 0, 100, 100), 'a');
    idx.insert(makeRect(500, 500, 600, 600), 'b');
    expect(idx.search(makeRect(50, 50, 150, 150))).toEqual(['a']);
    idx.remove(e1);
    expect(idx.all()).toEqual(['b']);
    idx.clear();
    expect(idx.size).toBe(0);
  });
});
