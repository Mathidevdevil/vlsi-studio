import { describe, expect, it } from 'vitest';
import { createEmptyCell, makeRect, shapeBoundingBox } from '../src/core';
import { runDrc as checkDrc } from '../src/drc';
import { computeDrcAutoFixes } from '../src/engine/drc';
import { generateMosPcell } from '../src/engine/pcell';
import { PDK_CATALOG, getPdkById, pdkToTechFile } from '../src/data/pdks';
import { TEMPLATE_CATALOG, buildTemplateWorkspace } from '../src/data/templates';
import { extractCellNetlist } from '../src/extract';
import { decodeShareState, encodeShareState } from '../src/utils/shareLink';
import {
  cameraToViewport,
  screenToLambda,
  viewportToCamera,
  zoomCameraAtCssPoint,
} from '../src/utils/canvasMath';

describe('Multi-PDK, Templates, PCell, Auto-Fix, and canvasMath', () => {
  it('supports all 7 educational PDKs with scaled rules and metal layers', () => {
    expect(PDK_CATALOG.length).toBe(7);
    const sky = pdkToTechFile(getPdkById('sky130A'));
    expect(sky.lambdaNm).toBe(75);
    expect(sky.layers.metal5.visible).toBe(true);
    expect(sky.layers.metal6.visible).toBe(false);

    const sc500 = pdkToTechFile(getPdkById('scmos_500'));
    expect(sc500.lambdaNm).toBe(250);
    expect(sc500.layers.metal3.visible).toBe(true);
    expect(sc500.layers.metal4.visible).toBe(false);
  });

  it('builds all 11 workspace templates and keeps key starter cells DRC clean', () => {
    expect(TEMPLATE_CATALOG.length).toBe(11);
    const skyPdk = getPdkById('sky130A');
    const skyTech = pdkToTechFile(skyPdk);

    for (const t of TEMPLATE_CATALOG) {
      const ws = buildTemplateWorkspace(t.id, skyPdk);
      expect(ws.library.cells[ws.library.topCellName]).toBeDefined();
    }

    for (const cleanId of ['nmos_test', 'inv_x1', 'nand2_x1', 'sram_6t', 'curr_mirror']) {
      const ws = buildTemplateWorkspace(cleanId, skyPdk);
      const drc = checkDrc(ws.library, ws.library.topCellName, skyTech);
      expect(drc.violations, `${cleanId} had DRC violations`).toEqual([]);
    }
  });

  it('generates DRC-clean multi-finger NMOS/PMOS PCells and extracts expected device count', () => {
    const skyTech = pdkToTechFile(getPdkById('sky130A'));
    for (const deviceType of ['nmos', 'pmos'] as const) {
      const pcell = generateMosPcell(
        { deviceType, wLambda: 10, lLambda: 2, fingers: 3, includeTap: false },
        skyTech,
      );
      const lib = {
        name: 'PCELL_TEST',
        techName: skyTech.name,
        topCellName: pcell.name,
        cells: { [pcell.name]: pcell },
      };
      const drc = checkDrc(lib, pcell.name, skyTech);
      expect(drc.violations).toEqual([]);
      const ext = extractCellNetlist(lib, pcell.name, skyTech, false);
      expect(ext.devices).toHaveLength(3);
      expect(ext.devices.every((d) => d.type === deviceType)).toBe(true);
    }
  });

  it('auto-fixes basic minWidth and enclosure DRC violations safely', () => {
    const skyTech = pdkToTechFile(getPdkById('sky130A'));
    const lam = skyTech.lambdaNm;
    const cell = {
      ...createEmptyCell('BAD'),
      shapes: [
        // metal1 width = 1*lam < 3*lam minWidth
        {
          id: 'm_thin',
          kind: 'rect' as const,
          layer: 'metal1' as const,
          rect: makeRect(0, 0, lam, 6 * lam),
        },
      ],
    };
    const lib = { name: 'T', techName: skyTech.name, topCellName: 'BAD', cells: { BAD: cell } };
    const before = checkDrc(lib, 'BAD', skyTech);
    expect(before.violations.length).toBeGreaterThan(0);

    const fixes = computeDrcAutoFixes(cell, before.violations, skyTech);
    expect(fixes.length).toBeGreaterThan(0);
    const fixedCell = {
      ...cell,
      shapes: cell.shapes.map((s) => fixes.find((f) => f.shapeId === s.id)?.updatedShape ?? s),
    };
    const after = checkDrc({ ...lib, cells: { BAD: fixedCell } }, 'BAD', skyTech);
    expect(after.violations).toEqual([]);
  });

  it('transforms CSS pointer coords to lambda cleanly across DPR/zoom/pan and round-trips share link', () => {
    const vp = { centerX: 750, centerY: 1500, scale: 0.16 };
    const size = { width: 1000, height: 700 };
    const cam = viewportToCamera(vp, size, 75, 12);
    const backVp = cameraToViewport(cam, size, 75, 12);
    expect(backVp.centerX).toBeCloseTo(vp.centerX, 6);
    expect(backVp.centerY).toBeCloseTo(vp.centerY, 6);
    expect(backVp.scale).toBeCloseTo(vp.scale, 6);

    const rect = { left: 220, top: 80, width: 1000, height: 700 };
    const res1 = screenToLambda(470, 320, rect, cam, 75, 0.5, 12);
    const zoomed = zoomCameraAtCssPoint(cam, res1.cssX, res1.cssY, cam.zoom * 2.25);
    const res2 = screenToLambda(470, 320, rect, zoomed, 75, 0.5, 12);
    expect(Math.abs(res2.lambdaX - res1.lambdaX)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(res2.lambdaY - res1.lambdaY)).toBeLessThanOrEqual(0.5);

    const ws = buildTemplateWorkspace('inv_x1', getPdkById('sky130A'));
    const hash = encodeShareState({
      v: 1,
      pdkId: 'sky130A',
      library: ws.library,
      schematic: ws.schematic,
      simulatorNetlist: ws.simulatorNetlist,
    });
    const decoded = decodeShareState(hash);
    expect(decoded?.pdkId).toBe('sky130A');
    expect(decoded?.library.topCellName).toBe('INV_X1');
    const firstShape = ws.library.cells.INV_X1?.shapes[0];
    expect(firstShape).toBeDefined();
    if (firstShape) expect(shapeBoundingBox(firstShape).x2).toBeGreaterThan(0);
  });
});
