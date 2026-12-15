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
  computeResizedRect,
  distributeShapes,
  hitTestCell,
  hitTestResizeHandle,
  mergeSameLayerShapes,
  pathToRects,
  selectByBox,
  snapPointWithGuides,
  splitShapeIntoRects,
} from '../src/layout/operations';
import {
  computeAdaptiveGridStep,
  dbuCameraToViewport,
  fitToBBox,
  hitToleranceDbu,
  pan,
  roundToGridDbu,
  screenToWorld,
  screenToWorldCam,
  snapPoint,
  viewportToDbuCamera,
  wheelZoomFactor,
  worldToScreen,
  worldToScreenCam,
  zoomAt,
  zoomAtScreenPoint,
  zoomDbuCameraAt,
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

  it('round-trips worldToScreen/screenToWorld across zooms, pans, negatives, and zoomAt invariance', () => {
    const sizes = [
      { width: 800, height: 600 },
      { width: 1280, height: 720 },
    ];
    const viewports = [
      { centerX: 0, centerY: 0, scale: 0.04 },
      { centerX: -1250, centerY: 3400, scale: 0.25 },
      { centerX: 4800, centerY: -900, scale: 1.5 },
    ];
    const pts = [point(0, 0), point(-850, -420), point(2460, 1890)];

    for (const size of sizes) {
      for (const vp of viewports) {
        for (const p of pts) {
          const sp = worldToScreen(vp, size, p.x, p.y);
          const rt = screenToWorld(vp, size, sp.x, sp.y);
          expect(rt).toEqual(p);
        }

        const cursor = { x: Math.round(size.width * 0.7), y: Math.round(size.height * 0.3) };
        const before = screenToWorld(vp, size, cursor.x, cursor.y);
        for (const factor of [0.5, 1.35, 2.5]) {
          const zoomed = zoomAt(vp, size, cursor, factor);
          const after = screenToWorld(zoomed, size, cursor.x, cursor.y);
          expect(Math.abs(after.x - before.x)).toBeLessThanOrEqual(1);
          expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(1);
        }

        const panned = pan(vp, 40, -20);
        expect(panned.centerX).toBeCloseTo(vp.centerX - 40 / vp.scale, 6);
        expect(panned.centerY).toBeCloseTo(vp.centerY - 20 / vp.scale, 6);
      }
    }

    const fit = fitToBBox(makeRect(-500, -500, 1500, 1500), { width: 500, height: 500 }, 50);
    expect(fit.centerX).toBe(500);
    expect(fit.centerY).toBe(500);
    expect(fit.scale).toBeCloseTo(0.2, 6);

    const fracSize = { width: 1024.5, height: 618.25 };
    const cam0 = viewportToDbuCamera({ centerX: 600, centerY: -400, scale: 0.12 }, fracSize);
    const rtVp = dbuCameraToViewport(cam0, fracSize);
    expect(rtVp.centerX).toBeCloseTo(600, 6);
    expect(rtVp.centerY).toBeCloseTo(-400, 6);
    const scrP = worldToScreenCam(cam0, 1340, -780);
    const invP = screenToWorldCam(cam0, scrP.x, scrP.y);
    expect(invP.x).toBe(1340);
    expect(invP.y).toBe(-780);
    const camZ = zoomDbuCameraAt(cam0, 312.4, 198.7, 1.12);
    const beforeW = screenToWorldCam(cam0, 312.4, 198.7);
    const afterW = screenToWorldCam(camZ, 312.4, 198.7);
    expect(afterW.rawX).toBeCloseTo(beforeW.rawX, 5);
    expect(afterW.rawY).toBeCloseTo(beforeW.rawY, 5);
    expect(wheelZoomFactor(-120, 0, false)).toBeGreaterThan(1);
    expect(wheelZoomFactor(120, 1, true)).toBeLessThan(1);
  });

  it('snaps to grid, edges, corners (priority), and handles negative coords + pixel hit tolerances', () => {
    expect(roundToGridDbu(-14, 10)).toBe(-10);
    expect(roundToGridDbu(-16, 10)).toBe(-20);
    expect(Object.is(roundToGridDbu(-0.2, 10), -0)).toBe(false);

    const candidates = {
      xEdges: [-1000, 1000, 2000],
      yEdges: [-500, 500, 1500],
      corners: [point(-1000, -500), point(2000, 1500)],
    };

    // Negative grid fallback (outside 8px * 1/0.1 = 80 DBU tolerance)
    const gridSnap = snapPoint(point(-334, -216), 10, candidates, 8, 0.1);
    expect(gridSnap).toEqual({ point: point(-330, -220), guides: [], snapKind: 'grid' });

    // Edge snap on Y axis only
    const edgeSnap = snapPoint(point(1503, 540), 10, candidates, 8, 0.1);
    expect(edgeSnap.point).toEqual(point(1500, 500));
    expect(edgeSnap.snapKind).toBe('edge');

    // Corner priority beats independent grid/edge when within tolerancePx/zoom
    const cornerSnap = snapPoint(point(-950, -455), 10, candidates, 8, 0.1);
    expect(cornerSnap.point).toEqual(point(-1000, -500));
    expect(cornerSnap.snapKind).toBe('corner');

    // Hit-test respects screen-pixel tolerance converted by zoom & topmost layer & rotated instance
    const lib = createDefaultLibrary();
    const cell: Cell = {
      ...createEmptyCell('HIT_ZOOM'),
      shapes: [
        { id: 'bot', kind: 'rect', layer: 'nwell', rect: makeRect(0, 0, 500, 500) },
        { id: 'top', kind: 'rect', layer: 'metal2', rect: makeRect(0, 0, 500, 500) },
      ],
      instances: [{ id: 'u1', cellName: 'INV', transform: makeTransform(10000, 0, 90, false) }],
    };
    const lowZoomTol = hitToleranceDbu(6, 0.05); // 120 DBU
    const highZoomTol = hitToleranceDbu(6, 1.0); // 8 DBU
    expect(hitTestCell(cell, lib, DEFAULT_TECH, point(580, 250), lowZoomTol)).toEqual({
      kind: 'shape',
      id: 'top',
    });
    expect(hitTestCell(cell, lib, DEFAULT_TECH, point(580, 250), highZoomTol)).toBeNull();
    // Rotated 90deg instance INV at x=10000 spans X [5400..10000], Y [0..1600]
    expect(hitTestCell(cell, lib, DEFAULT_TECH, point(6000, 400), lowZoomTol)).toEqual({
      kind: 'instance',
      id: 'u1',
    });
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

  it('hit-tests reversed shapes, skips hidden/locked layers, and picks topmost shape', () => {
    const baseLib = createDefaultLibrary();
    const baseCell = createEmptyCell('HIT_ORDER');
    const tech = {
      ...DEFAULT_TECH,
      layers: {
        ...DEFAULT_TECH.layers,
        poly: { ...DEFAULT_TECH.layers.poly, visible: false },
        nwell: { ...DEFAULT_TECH.layers.nwell, selectable: false },
      },
    };
    const revShape: Shape = {
      id: 'rev',
      kind: 'rect',
      layer: 'metal1',
      rect: { x1: 400, y1: 400, x2: 0, y2: 0 },
    };
    const cell: Cell = {
      ...baseCell,
      shapes: [
        revShape,
        { id: 'top_m1', kind: 'rect', layer: 'metal1', rect: makeRect(0, 0, 400, 400) },
        { id: 'hidden_poly', kind: 'rect', layer: 'poly', rect: makeRect(0, 0, 400, 400) },
        { id: 'locked_nw', kind: 'rect', layer: 'nwell', rect: makeRect(0, 0, 400, 400) },
      ],
    };
    const lib = { ...baseLib, cells: { ...baseLib.cells, [cell.name]: cell } };
    // Both metal1 rects overlap at (200, 200); top_m1 was appended last so it must win.
    const hit = hitTestCell(cell, lib, tech, { x: 200, y: 200 }, 20);
    expect(hit).toEqual({ kind: 'shape', id: 'top_m1' });
    // Even if only reversed rect remains, normalized bounds allow hit-testing
    const revOnlyCell: Cell = { ...baseCell, shapes: [revShape] };
    expect(hitTestCell(revOnlyCell, lib, tech, { x: 150, y: 150 }, 20)).toEqual({
      kind: 'shape',
      id: 'rev',
    });
  });

  it('hit-tests 8 resize handles and anchors opposite corner when resizing', () => {
    const rect = makeRect(100, 200, 500, 600);
    expect(hitTestResizeHandle(rect, { x: 500, y: 600 }, 20)).toBe('ne');
    expect(hitTestResizeHandle(rect, { x: 100, y: 200 }, 20)).toBe('sw');
    expect(hitTestResizeHandle(rect, { x: 300, y: 600 }, 20)).toBe('n');
    expect(hitTestResizeHandle(rect, { x: 300, y: 400 }, 20)).toBeNull();

    // Dragging NE corner past SW still normalizes cleanly with (100, 200) anchored
    expect(computeResizedRect(rect, 'ne', { x: 700, y: 800 })).toEqual(
      makeRect(100, 200, 700, 800),
    );
    expect(computeResizedRect(rect, 'ne', { x: 50, y: 100 })).toEqual(makeRect(50, 100, 100, 200));
  });
});
