import { describe, expect, it } from 'vitest';
import { createDefaultSchematicProject } from '../src/schematic/defaults';
import {
  fitSchematicCamera,
  hitTestSchematic,
  schScreenToWorld,
  schWorldToScreen,
  selectSchematicByBox,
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
});
