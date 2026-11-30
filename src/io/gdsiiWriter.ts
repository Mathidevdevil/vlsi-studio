/**
 * GDSII stream writer exporting VLSI Studio Library/Cell/TechFile into binary `.gds`.
 * Zero DOM or React dependencies.
 */

import {
  DEFAULT_TECH,
  applyTransformToPoint,
  type Library,
  type TechFile,
  type Transform,
} from '../core';
import { GDS_REC, GdsWriter } from './gdsiiCodec';

function writeStransAndAngle(w: GdsWriter, transform: Transform): void {
  if (transform.mirrorX || transform.rotation !== 0) {
    w.uint16(GDS_REC.STRANS, transform.mirrorX ? 0x8000 : 0x0000);
    if (transform.rotation !== 0) {
      w.real8(GDS_REC.ANGLE, [transform.rotation]);
    }
  }
}

/** Exports an entire Library into binary GDSII stream bytes (1 DBU = 1 nm = 1e-9 m). */
export function exportLibraryToGdsii(library: Library, tech: TechFile = DEFAULT_TECH): Uint8Array {
  const w = new GdsWriter();
  const now = new Date();
  w.int2(GDS_REC.HEADER, [600]);
  w.timestamp(GDS_REC.BGNLIB, now);
  w.ascii(GDS_REC.LIBNAME, library.name || 'VLSI_LIB');
  w.real8(GDS_REC.UNITS, [1e-3, 1e-9]);

  const cellNames = Object.keys(library.cells).sort((a, b) => {
    if (a === library.topCellName) return 1;
    if (b === library.topCellName) return -1;
    return a.localeCompare(b);
  });

  for (const name of cellNames) {
    const cell = library.cells[name];
    if (!cell) continue;
    w.timestamp(GDS_REC.BGNSTR, now);
    w.ascii(GDS_REC.STRNAME, cell.name);

    for (const shp of cell.shapes) {
      const layerDef = tech.layers[shp.layer];
      w.empty(GDS_REC.BOUNDARY);
      w.int2(GDS_REC.LAYER, [layerDef.gdsLayer]);
      w.int2(GDS_REC.DATATYPE, [layerDef.gdsDatatype]);
      if (shp.kind === 'rect') {
        const { x1, y1, x2, y2 } = shp.rect;
        w.int4(GDS_REC.XY, [x1, y1, x2, y1, x2, y2, x1, y2, x1, y1]);
      } else {
        const coords: number[] = [];
        for (const p of shp.polygon.points) coords.push(p.x, p.y);
        const first = shp.polygon.points[0];
        if (first) coords.push(first.x, first.y);
        w.int4(GDS_REC.XY, coords);
      }
      w.empty(GDS_REC.ENDEL);
    }

    for (const inst of cell.instances) {
      if (inst.array) {
        w.empty(GDS_REC.AREF);
        w.ascii(GDS_REC.SNAME, inst.cellName);
        writeStransAndAngle(w, inst.transform);
        w.int2(GDS_REC.COLROW, [inst.array.cols, inst.array.rows]);
        const p0 = applyTransformToPoint(inst.transform, { x: 0, y: 0 });
        const pCol = applyTransformToPoint(inst.transform, {
          x: inst.array.cols * inst.array.colPitchDbu,
          y: 0,
        });
        const pRow = applyTransformToPoint(inst.transform, {
          x: 0,
          y: inst.array.rows * inst.array.rowPitchDbu,
        });
        w.int4(GDS_REC.XY, [p0.x, p0.y, pCol.x, pCol.y, pRow.x, pRow.y]);
        w.empty(GDS_REC.ENDEL);
      } else {
        w.empty(GDS_REC.SREF);
        w.ascii(GDS_REC.SNAME, inst.cellName);
        writeStransAndAngle(w, inst.transform);
        w.int4(GDS_REC.XY, [inst.transform.dx, inst.transform.dy]);
        w.empty(GDS_REC.ENDEL);
      }
    }

    for (const lbl of cell.labels) {
      const layerDef = tech.layers[lbl.layer];
      w.empty(GDS_REC.TEXT);
      w.int2(GDS_REC.LAYER, [layerDef.gdsLayer]);
      w.int2(GDS_REC.TEXTTYPE, [layerDef.gdsDatatype]);
      w.int4(GDS_REC.XY, [lbl.position.x, lbl.position.y]);
      w.ascii(GDS_REC.STRING, lbl.text);
      w.empty(GDS_REC.ENDEL);
    }

    w.empty(GDS_REC.ENDSTR);
  }

  w.empty(GDS_REC.ENDLIB);
  return w.toUint8Array();
}
