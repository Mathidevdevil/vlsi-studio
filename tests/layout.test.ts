import { describe, expect, it } from 'vitest';
import {
  createDefaultLibrary,
  createEmptyCell,
  makeManhattanPolygon,
  makeRect,
  makeTransform,
  point,
  shapeBoundingBox,
  type Cell,
  type Shape,
} from '../src/core';
import { DEFAULT_TECH } from '../src/core/tech';
import { exportCellToMag, importCellFromMag } from '../src/io/mag';
import {
  alignShapes,
  distributeShapes,
  hitTestCell,
  mergeSameLayerShapes,
  pathToRects,
  selectByBox,
  snapPointWithGuides,
  splitShapeIntoRects,
} from '../src/layout/operations';
import {
  computeAdaptiveGridStep,
  screenToWorld,
  worldToScreen,
  zoomAtScreenPoint,
} from '../src/layout/viewport';

describe('Layout Editor Pure Operations & .mag I/O', () => {
  it('converts world <-> screen and zooms preserving cursor world point', () => {
    const size = { width: 1000, height: 800 };
    const vp = { centerX: 1000, centerY: 2000, scale: 0.1 };
    const pt = screenToWorld(vp, size, 650, 250);
    const back = worldToScreen(vp, size, pt.x, pt.y);
    expect(Math.round(back.x)).toBe(650);
    expect(Math.round(back.y)).toBe(250);

    const zoomed = zoomAtScreenPoint(vp, size, 650, 250, 2);
    const afterPt = screenToWorld(zoomed, size, 650, 250);
    expect(Math.abs(afterPt.x - pt.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(afterPt.y - pt.y)).toBeLessThanOrEqual(1);

    const grid = computeAdaptiveGridStep(0.05, 10);
    expect(grid.minorDbu).toBeGreaterThanOrEqual(200);
  });

  it('performs hit-testing and window vs crossing selection', () => {
    const lib = createDefaultLibrary();
    const cell: Cell = {
      ...createEmptyCell('SEL_TEST'),
      shapes: [
        { id: 'r1', kind: 'rect', layer: 'metal1', rect: makeRect(0, 0, 500, 500) },
        { id: 'r2', kind: 'rect', layer: 'poly', rect: makeRect(800, 0, 1200, 500) },
      ],
    };

    const hit = hitTestCell(cell, lib, DEFAULT_TECH, point(250, 250), 10);
    expect(hit).toEqual({ kind: 'shape', id: 'r1' });

    // Window mode only gets r1 (r2 partially outside)
    const box = makeRect(-50, -50, 900, 600);
    expect(selectByBox(cell, lib, DEFAULT_TECH, box, 'window')).toEqual([
      { kind: 'shape', id: 'r1' },
    ]);
    // Crossing mode gets both r1 and r2
    expect(selectByBox(cell, lib, DEFAULT_TECH, box, 'crossing')).toEqual([
      { kind: 'shape', id: 'r1' },
      { kind: 'shape', id: 'r2' },
    ]);
  });

  it('snaps to shape edges with alignment guides', () => {
    const lib = createDefaultLibrary();
    const cell: Cell = {
      ...createEmptyCell('SNAP'),
      shapes: [{ id: 'a', kind: 'rect', layer: 'metal1', rect: makeRect(1000, 1000, 2000, 2000) }],
    };
    const res = snapPointWithGuides(point(1012, 503), cell, lib, 10, 30);
    expect(res.point.x).toBe(1000);
    expect(res.point.y).toBe(500);
    expect(res.guides).toEqual([{ axis: 'x', value: 1000 }]);
  });

  it('merges same-layer shapes and splits Manhattan polygons back into rects', () => {
    let seq = 0;
    const shapes: Shape[] = [
      { id: 's1', kind: 'rect', layer: 'metal1', rect: makeRect(0, 0, 600, 300) },
      { id: 's2', kind: 'rect', layer: 'metal1', rect: makeRect(300, 0, 600, 600) },
    ];
    const merged = mergeSameLayerShapes(shapes, () => `m_${++seq}`);
    expect(merged).toHaveLength(1);
    const mergedPoly = merged[0];
    if (!mergedPoly) throw new Error('Expected merged polygon');
    expect(mergedPoly.kind).toBe('polygon');

    const split = splitShapeIntoRects(mergedPoly, () => `sp_${++seq}`);
    expect(split.length).toBeGreaterThanOrEqual(2);
    expect(split.every((s) => s.kind === 'rect')).toBe(true);

    // Path conversion
    const pathRects = pathToRects([point(0, 0), point(500, 0), point(500, 400)], 200);
    expect(pathRects).toHaveLength(2);
  });

  it('aligns in 6 directions and distributes evenly', () => {
    const shapes: Shape[] = [
      { id: 'a', kind: 'rect', layer: 'metal1', rect: makeRect(0, 0, 100, 100) },
      { id: 'b', kind: 'rect', layer: 'metal1', rect: makeRect(300, 200, 500, 400) },
      { id: 'c', kind: 'rect', layer: 'metal1', rect: makeRect(900, 500, 1000, 700) },
    ];
    const leftAligned = alignShapes(shapes, 'left');
    expect(leftAligned.map((s) => shapeBoundingBox(s).x1)).toEqual([0, 0, 0]);
    const rightAligned = alignShapes(shapes, 'right');
    expect(rightAligned.map((s) => shapeBoundingBox(s).x2)).toEqual([1000, 1000, 1000]);
    const topAligned = alignShapes(shapes, 'top');
    expect(topAligned.map((s) => shapeBoundingBox(s).y2)).toEqual([700, 700, 700]);
    const botAligned = alignShapes(shapes, 'bottom');
    expect(botAligned.map((s) => shapeBoundingBox(s).y1)).toEqual([0, 0, 0]);
    const cxAligned = alignShapes(shapes, 'centerX');
    expect(cxAligned.map((s) => (shapeBoundingBox(s).x1 + shapeBoundingBox(s).x2) / 2)).toEqual([
      500, 500, 500,
    ]);
    const cyAligned = alignShapes(shapes, 'centerY');
    expect(cyAligned.map((s) => (shapeBoundingBox(s).y1 + shapeBoundingBox(s).y2) / 2)).toEqual([
      350, 350, 350,
    ]);

    const distH = distributeShapes(shapes, 'horizontal');
    const s0 = distH[0];
    const s1 = distH[1];
    const s2 = distH[2];
    if (!s0 || !s1 || !s2) throw new Error('Expected 3 shapes');
    const b0 = shapeBoundingBox(s0);
    const b1 = shapeBoundingBox(s1);
    const b2 = shapeBoundingBox(s2);
    expect(b1.x1 - b0.x2).toBe(b2.x1 - b1.x2);

    // Also verify polygon transform helper works
    const polyShape: Shape = {
      id: 'p',
      kind: 'polygon',
      layer: 'poly',
      polygon: makeManhattanPolygon([point(0, 0), point(200, 0), point(200, 100), point(0, 100)]),
    };
    expect(shapeBoundingBox(polyShape)).toEqual({ x1: 0, y1: 0, x2: 200, y2: 100 });
  });

  it('round-trips shapes, labels, and instance transforms via Magic .mag', () => {
    const lib = createDefaultLibrary();
    const inv = lib.cells.INV;
    if (!inv) throw new Error('Missing INV');
    const cellWithInst: Cell = {
      ...inv,
      instances: [
        {
          id: 'u_sub',
          cellName: 'TGATE',
          transform: makeTransform(3000, 1000, 90, true),
        },
      ],
    };

    const magText = exportCellToMag(cellWithInst);
    const imported = importCellFromMag(magText, 'INV_MAG');
    expect(imported.shapes.length).toBe(cellWithInst.shapes.length);
    expect(imported.instances).toHaveLength(1);
    expect(imported.instances[0]?.cellName).toBe('TGATE');
    expect(imported.instances[0]?.transform).toEqual(makeTransform(3000, 1000, 90, true));
    expect(imported.labels.some((l) => l.text === 'A')).toBe(true);
  });
});
