import { describe, expect, it } from 'vitest';
import { createDefaultSchematicProject } from '../src/schematic/defaults';
import { findSchematicMatches, focusCameraOnMatch } from '../src/schematic/schematicSearch';
import type { SchematicSheet } from '../src/schematic/types';
import {
  SCH_MAX_ZOOM,
  SCH_MIN_ZOOM,
  findNearestSchematicPin,
  fitSchBoxCamera,
  fitSchematicCamera,
  getSheetBoundingBox,
  hitTestSchematic,
  schScreenToWorld,
  schWorldToScreen,
  selectSchematicByBox,
  snapSchematicPoint,
  zoomSchematicCameraAt,
  type SchematicCamera,
} from '../src/schematic/viewport';

describe('Schematic Viewport & Pointer Math', () => {
  it('round-trips world <-> screen transforms across zoom and pan', () => {
    const cams: SchematicCamera[] = [
      { panX: 0, panY: 0, zoom: 1 },
      { panX: 145, panY: -82, zoom: 0.65 },
      { panX: -320, panY: 210, zoom: 2.25 },
    ];
    for (const cam of cams) {
      for (const pt of [
        { x: 0, y: 0 },
        { x: 240, y: -160 },
        { x: -120, y: 480 },
      ]) {
        const s = schWorldToScreen(cam, pt.x, pt.y);
        const w = schScreenToWorld(cam, s.x, s.y, 20);
        expect(w.rawX).toBeCloseTo(pt.x, 6);
        expect(w.rawY).toBeCloseTo(pt.y, 6);
        expect(w.x).toBe(pt.x);
        expect(w.y).toBe(pt.y);
      }
    }
  });

  it('keeps the world point under cursor locked during wheel zoom', () => {
    const cam: SchematicCamera = { panX: 90, panY: -40, zoom: 0.85 };
    const cursor = { x: 437, y: 289 };
    const before = schScreenToWorld(cam, cursor.x, cursor.y, 20);
    const zoomed = zoomSchematicCameraAt(cam, cursor.x, cursor.y, 1.35);
    const after = schScreenToWorld(zoomed, cursor.x, cursor.y, 20);
    expect(after.rawX).toBeCloseTo(before.rawX, 6);
    expect(after.rawY).toBeCloseTo(before.rawY, 6);
  });

  it('hit-tests instances and wires with zoom-compensated tolerance and normalized marquee box', () => {
    const proj = createDefaultSchematicProject();
    const inv = proj.sheets.INV;
    if (!inv) throw new Error('Missing INV sheet');

    const hitInst = hitTestSchematic(inv, proj.customSymbols, 204, 122, 8, 1);
    expect(hitInst).toEqual({ kind: 'instance', id: 'inv_mp1' });

    const hitWire = hitTestSchematic(inv, proj.customSymbols, 260, 184, 8, 0.5);
    expect(hitWire?.kind).toBe('wire');

    const boxHits = selectSchematicByBox(inv, { x1: 250, y1: 290, x2: 150, y2: 70 });
    expect(boxHits).toContain('inv_mp1');
    expect(boxHits).toContain('inv_mn1');

    const fitted = fitSchematicCamera(inv, { width: 800, height: 600 });
    expect(fitted.zoom).toBeGreaterThan(0.5);
    expect(fitted.zoom).toBeLessThanOrEqual(2);
  });

  it('magnetically snaps near symbol pins within screen-pixel tolerance', () => {
    const proj = createDefaultSchematicProject();
    const inv = proj.sheets.INV;
    if (!inv) throw new Error('Missing INV sheet');
    const mp1 = inv.instances.find((i) => i.id === 'inv_mp1');
    if (!mp1) throw new Error('Missing inv_mp1');

    // inv_mp1 gate pin is at (x - 40, y) when unrotated
    const gatePinX = mp1.x - 40;
    const gatePinY = mp1.y;

    const pin = findNearestSchematicPin(inv, proj.customSymbols, gatePinX + 6, gatePinY - 5, 14, 1);
    expect(pin).not.toBeNull();
    expect(pin?.x).toBe(gatePinX);
    expect(pin?.y).toBe(gatePinY);
    expect(pin?.pinName).toBe('G');

    const cam: SchematicCamera = { panX: 0, panY: 0, zoom: 1 };
    const snapped = snapSchematicPoint(inv, proj.customSymbols, cam, gatePinX + 7, gatePinY + 4);
    expect(snapped.x).toBe(gatePinX);
    expect(snapped.y).toBe(gatePinY);
    expect(snapped.snappedPin?.refDes).toBe(mp1.refDes);

    // Excluding moving instance ignores its own pins
    const excluded = findNearestSchematicPin(
      inv,
      proj.customSymbols,
      gatePinX + 2,
      gatePinY + 2,
      14,
      1,
      new Set([mp1.id]),
    );
    expect(excluded?.instId).not.toBe(mp1.id);
  });

  it('fits 800+ instance large schematics below 20% zoom with 8% padding and dynamic [0.02, 8.0] bounds', () => {
    const instances: SchematicSheet['instances'][number][] = [];
    for (let c = 0; c < 42; c++) {
      for (let r = 0; r < 20; r++) {
        instances.push({
          id: `i_${c}_${r}`,
          refDes: `U${c * 20 + r}`,
          kind: 'nmos',
          x: c * 260,
          y: r * 140,
          rotation: 0,
          mirrorX: false,
          properties: {},
        });
      }
    }
    const largeSheet: SchematicSheet = {
      name: 'uart_tx',
      instances,
      wires: [{ id: 'w1', x1: -100, y1: 0, x2: 10800, y2: 2700 }],
      labels: [{ id: 'l1', x: 500, y: 100, name: 'n_17' }],
    };

    const viewSize = { width: 900, height: 600 };
    const cam = fitSchematicCamera(largeSheet, viewSize);
    expect(cam.zoom).toBeGreaterThanOrEqual(SCH_MIN_ZOOM);
    expect(cam.zoom).toBeLessThan(0.2);

    const bbox = getSheetBoundingBox(largeSheet);
    if (!bbox) throw new Error('Missing bbox');
    const topLeft = schWorldToScreen(cam, bbox.x1, bbox.y1);
    const botRight = schWorldToScreen(cam, bbox.x2, bbox.y2);
    expect(topLeft.x).toBeGreaterThan(0);
    expect(topLeft.y).toBeGreaterThan(0);
    expect(botRight.x).toBeLessThan(viewSize.width);
    expect(botRight.y).toBeLessThan(viewSize.height);

    // Zoom range supports 2% .. 800%
    const zoomedOut = zoomSchematicCameraAt({ panX: 0, panY: 0, zoom: 0.05 }, 400, 300, 0.1);
    expect(zoomedOut.zoom).toBe(SCH_MIN_ZOOM);
    const zoomedIn = zoomSchematicCameraAt({ panX: 0, panY: 0, zoom: 4 }, 400, 300, 5);
    expect(zoomedIn.zoom).toBe(SCH_MAX_ZOOM);

    // Zoom-invariant hit testing at 5% zoom vs 200% zoom (12 / zoom world tol)
    const edgeInst = instances[instances.length - 1];
    if (!edgeInst) throw new Error('Missing edge instance');
    const missAt200 = hitTestSchematic(largeSheet, {}, edgeInst.x + 80, edgeInst.y, 12, 2.0);
    expect(missAt200).toBeNull();
    const hitAt05 = hitTestSchematic(largeSheet, {}, edgeInst.x + 80, edgeInst.y, 12, 0.05);
    expect(hitAt05).toEqual({ kind: 'instance', id: edgeInst.id });

    // Zoom-to-Box & Instance/Net Search
    const boxCam = fitSchBoxCamera(
      { x1: 1000, y1: 400, x2: 2000, y2: 1000 },
      { width: 1000, height: 600 },
    );
    expect(boxCam.zoom).toBeCloseTo(0.92, 2);

    const targetInst = instances[151];
    if (!targetInst) throw new Error('Missing U151');

    const instMatches = findSchematicMatches(largeSheet, {}, { w1: 'n_17' }, 'U151');
    expect(instMatches[0]?.instanceId).toBe(targetInst.id);
    const netMatches = findSchematicMatches(largeSheet, {}, { w1: 'n_17' }, 'n_17');
    expect(netMatches[0]?.netName).toBe('n_17');
    if (!instMatches[0]) throw new Error('Expected match');
    const focused = focusCameraOnMatch(instMatches[0].bbox, viewSize);
    expect(focused.zoom).toBeGreaterThan(0.5);
  });
});
