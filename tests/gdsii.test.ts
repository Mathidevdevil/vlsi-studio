import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TECH,
  buildInvCell,
  makeManhattanPolygon,
  makeRect,
  makeTransform,
  type Library,
} from '../src/core';
import { GDS_REC, GdsWriter, decodeIbmReal64, encodeIbmReal64 } from '../src/io/gdsiiCodec';
import {
  exportLibraryToGdsii as exportGds,
  importGdsiiToLibrary as importGds,
} from '../src/io/gdsii';

function collectRecordHeaders(bytes: Uint8Array): number[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headers: number[] = [];
  let off = 0;
  while (off + 4 <= bytes.length) {
    const len = view.getUint16(off, false);
    const hdr = view.getUint16(off + 2, false);
    headers.push(hdr);
    off += len;
  }
  return headers;
}

describe('GDSII Reader & Writer (Phase 9)', () => {
  it('encodes and decodes 8-byte IBM System/360 reals accurately', () => {
    const values = [0, 1, -1, 1e-3, 1e-9, 90, 180, 270, 0.125, -42.625, 3.14159265358979];
    for (const val of values) {
      const encoded = encodeIbmReal64(val);
      expect(encoded.length).toBe(8);
      const view = new DataView(encoded.buffer);
      const decoded = decodeIbmReal64(view, 0);
      if (val === 0) {
        expect(decoded).toBe(0);
      } else {
        expect(Math.abs(decoded - val) / Math.abs(val)).toBeLessThan(1e-12);
      }
    }
  });

  it('round-trips rects, polygons, SREF (rotated+mirrored), AREF, TEXT and all layers', () => {
    const inv = buildInvCell();
    const topCell = {
      name: 'TOP_CHIP',
      shapes: [
        {
          id: 'r1',
          kind: 'rect' as const,
          layer: 'metal2' as const,
          rect: makeRect(0, 0, 1000, 400),
        },
        {
          id: 'p1',
          kind: 'polygon' as const,
          layer: 'metal3' as const,
          polygon: makeManhattanPolygon([
            { x: 0, y: 1000 },
            { x: 800, y: 1000 },
            { x: 800, y: 1400 },
            { x: 400, y: 1400 },
            { x: 400, y: 2000 },
            { x: 0, y: 2000 },
          ]),
        },
        {
          id: 'v1',
          kind: 'rect' as const,
          layer: 'via1' as const,
          rect: makeRect(200, 100, 460, 360),
        },
      ],
      instances: [
        {
          id: 'i1',
          cellName: 'INV',
          transform: makeTransform(1200, 300, 90, true),
        },
        {
          id: 'arr1',
          cellName: 'INV',
          transform: makeTransform(5000, 0, 0, false),
          array: { rows: 2, cols: 3, rowPitchDbu: 5000, colPitchDbu: 3000 },
        },
      ],
      labels: [
        { id: 'l1', layer: 'metal1' as const, position: { x: 100, y: 200 }, text: 'OUT_SIG' },
      ],
      ports: [],
      revision: 0,
    };

    const lib: Library = {
      name: 'TEST_GDS_LIB',
      techName: DEFAULT_TECH.name,
      topCellName: 'TOP_CHIP',
      cells: { INV: inv, TOP_CHIP: topCell },
    };

    const gdsBytes = exportGds(lib, DEFAULT_TECH);
    const headers = collectRecordHeaders(gdsBytes);
    expect(headers).toContain(GDS_REC.HEADER);
    expect(headers).toContain(GDS_REC.BGNLIB);
    expect(headers).toContain(GDS_REC.LIBNAME);
    expect(headers).toContain(GDS_REC.UNITS);
    expect(headers).toContain(GDS_REC.BGNSTR);
    expect(headers).toContain(GDS_REC.STRNAME);
    expect(headers).toContain(GDS_REC.BOUNDARY);
    expect(headers).toContain(GDS_REC.SREF);
    expect(headers).toContain(GDS_REC.AREF);
    expect(headers).toContain(GDS_REC.TEXT);
    expect(headers).toContain(GDS_REC.ENDSTR);
    expect(headers).toContain(GDS_REC.ENDLIB);

    const parsed = importGds(gdsBytes, DEFAULT_TECH);
    expect(parsed.name).toBe('TEST_GDS_LIB');
    expect(parsed.topCellName).toBe('TOP_CHIP');
    expect(parsed.cells.INV?.shapes.length).toBe(inv.shapes.length);

    const pTop = parsed.cells.TOP_CHIP;
    expect(pTop).toBeDefined();
    expect(pTop?.shapes.length).toBe(3);
    expect(pTop?.shapes[0]?.layer).toBe('metal2');
    expect(pTop?.shapes[1]?.kind).toBe('polygon');
    expect(pTop?.shapes[1]?.layer).toBe('metal3');
    expect(pTop?.shapes[2]?.layer).toBe('via1');
    expect(pTop?.instances[0]?.transform).toEqual({
      dx: 1200,
      dy: 300,
      rotation: 90,
      mirrorX: true,
    });
    expect(pTop?.instances[1]?.array).toEqual({
      rows: 2,
      cols: 3,
      rowPitchDbu: 5000,
      colPitchDbu: 3000,
    });
    expect(pTop?.labels[0]?.text).toBe('OUT_SIG');
  });

  it('imports GDSII PATH records cleanly using WIDTH and TechFile layer map', () => {
    const w = new GdsWriter();
    w.int2(GDS_REC.HEADER, [600]);
    w.timestamp(GDS_REC.BGNLIB);
    w.ascii(GDS_REC.LIBNAME, 'PATHLIB');
    w.real8(GDS_REC.UNITS, [1e-3, 1e-9]);
    w.timestamp(GDS_REC.BGNSTR);
    w.ascii(GDS_REC.STRNAME, 'PATH_CELL');
    w.empty(GDS_REC.PATH);
    w.int2(GDS_REC.LAYER, [DEFAULT_TECH.layers.metal1.gdsLayer]);
    w.int2(GDS_REC.DATATYPE, [DEFAULT_TECH.layers.metal1.gdsDatatype]);
    w.int4(GDS_REC.WIDTH, [240]);
    w.int4(GDS_REC.XY, [0, 500, 1000, 500]);
    w.empty(GDS_REC.ENDEL);
    w.empty(GDS_REC.ENDSTR);
    w.empty(GDS_REC.ENDLIB);

    const parsed = importGds(w.toUint8Array(), DEFAULT_TECH);
    const shapes = parsed.cells.PATH_CELL?.shapes ?? [];
    expect(shapes).toHaveLength(1);
    expect(shapes[0]?.layer).toBe('metal1');
    if (shapes[0]?.kind === 'rect') {
      expect(shapes[0].rect).toEqual(makeRect(-120, 380, 1120, 620));
    }
  });
});
