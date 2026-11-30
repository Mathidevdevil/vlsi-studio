/**
 * GDSII stream reader & writer bridging VLSI Studio Library/Cell/TechFile with binary `.gds`.
 * Zero DOM or React dependencies.
 */

import {
  DEFAULT_TECH,
  makeManhattanPolygon,
  makeRect,
  makeTransform,
  type Cell,
  type Instance,
  type InstanceArray,
  type Label,
  type LayerId,
  type Library,
  type Point,
  type Rotation,
  type Shape,
  type TechFile,
} from '../core';
import { GDS_REC, decodeIbmReal64 } from './gdsiiCodec';

export { encodeIbmReal64, decodeIbmReal64, GDS_REC } from './gdsiiCodec';
export { exportLibraryToGdsii } from './gdsiiWriter';

function buildLayerLookup(tech: TechFile): {
  exact: Map<string, LayerId>;
  byGdsLayer: Map<number, LayerId>;
} {
  const exact = new Map<string, LayerId>();
  const byGdsLayer = new Map<number, LayerId>();
  for (const [id, def] of Object.entries(tech.layers)) {
    const lid = id as LayerId;
    exact.set(`${def.gdsLayer}:${def.gdsDatatype}`, lid);
    if (!byGdsLayer.has(def.gdsLayer)) byGdsLayer.set(def.gdsLayer, lid);
  }
  return { exact, byGdsLayer };
}

function normalizeRotation(angleDeg: number): Rotation {
  const norm = (((Math.round(angleDeg / 90) * 90) % 360) + 360) % 360;
  if (norm === 90 || norm === 180 || norm === 270) return norm;
  return 0;
}

function bboxFromPoints(pts: readonly Point[]) {
  if (pts.length === 0) return null;
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  for (const p of pts) {
    if (p.x < x1) x1 = p.x;
    if (p.y < y1) y1 = p.y;
    if (p.x > x2) x2 = p.x;
    if (p.y > y2) y2 = p.y;
  }
  return makeRect(x1, y1, x2, y2);
}

function pointsFormAxisAlignedRect(pts: readonly Point[]): boolean {
  const unique =
    pts.length > 1 && pts[0]?.x === pts[pts.length - 1]?.x && pts[0]?.y === pts[pts.length - 1]?.y
      ? pts.slice(0, -1)
      : pts;
  if (unique.length !== 4) return false;
  const xs = new Set(unique.map((p) => p.x));
  const ys = new Set(unique.map((p) => p.y));
  return xs.size === 2 && ys.size === 2;
}

/** Parses a binary GDSII stream into a `Library` scaled to 1 DBU = 1 nm. */
export function importGdsiiToLibrary(
  bytes: Uint8Array,
  tech: TechFile = DEFAULT_TECH,
  fallbackLibName = 'GDS_IMPORT',
): Library {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const { exact, byGdsLayer } = buildLayerLookup(tech);
  const resolveLayer = (gdsLayer: number, datatype: number): LayerId =>
    exact.get(`${gdsLayer}:${datatype}`) ?? byGdsLayer.get(gdsLayer) ?? 'metal1';

  let offset = 0;
  let dbuScaleToNm = 1;
  let libName = fallbackLibName;
  const cells: Record<string, Cell> = {};
  const referenced = new Set<string>();

  let curCell: { name: string; shapes: Shape[]; instances: Instance[]; labels: Label[] } | null =
    null;
  type ElKind = 'BOUNDARY' | 'PATH' | 'SREF' | 'AREF' | 'TEXT' | null;
  let curEl: ElKind = null;
  let elLayer = 0;
  let elDatatype = 0;
  let elWidth = 0;
  let elSname = '';
  let elText = '';
  let elStrans = 0;
  let elAngle = 0;
  let elCols = 1;
  let elRows = 1;
  let elXy: number[] = [];
  let seq = 0;

  const readAscii = (start: number, len: number): string => {
    let s = '';
    for (let i = 0; i < len; i++) {
      const ch = view.getUint8(start + i);
      if (ch === 0) break;
      s += String.fromCharCode(ch);
    }
    return s;
  };

  while (offset + 4 <= bytes.length) {
    const recLen = view.getUint16(offset, false);
    if (recLen < 4 || offset + recLen > bytes.length) {
      throw new Error(`Malformed GDSII record length ${recLen} at offset ${offset}`);
    }
    const header = view.getUint16(offset + 2, false);
    const dataStart = offset + 4;
    const dataLen = recLen - 4;

    switch (header) {
      case GDS_REC.LIBNAME:
        libName = readAscii(dataStart, dataLen) || fallbackLibName;
        break;
      case GDS_REC.UNITS:
        if (dataLen >= 16) {
          const metersPerDbu = decodeIbmReal64(view, dataStart + 8);
          if (metersPerDbu > 0) dbuScaleToNm = metersPerDbu / 1e-9;
        }
        break;
      case GDS_REC.BGNSTR:
        curCell = { name: `CELL_${++seq}`, shapes: [], instances: [], labels: [] };
        break;
      case GDS_REC.STRNAME:
        if (curCell) curCell.name = readAscii(dataStart, dataLen) || curCell.name;
        break;
      case GDS_REC.ENDSTR:
        if (curCell) {
          cells[curCell.name] = {
            name: curCell.name,
            shapes: curCell.shapes,
            instances: curCell.instances,
            labels: curCell.labels,
            ports: [],
            revision: 0,
          };
          curCell = null;
        }
        break;
      case GDS_REC.BOUNDARY:
      case GDS_REC.PATH:
      case GDS_REC.SREF:
      case GDS_REC.AREF:
      case GDS_REC.TEXT:
        curEl =
          header === GDS_REC.BOUNDARY
            ? 'BOUNDARY'
            : header === GDS_REC.PATH
              ? 'PATH'
              : header === GDS_REC.SREF
                ? 'SREF'
                : header === GDS_REC.AREF
                  ? 'AREF'
                  : 'TEXT';
        elLayer = 0;
        elDatatype = 0;
        elWidth = 0;
        elSname = '';
        elText = '';
        elStrans = 0;
        elAngle = 0;
        elCols = 1;
        elRows = 1;
        elXy = [];
        break;
      case GDS_REC.LAYER:
        if (dataLen >= 2) elLayer = view.getInt16(dataStart, false);
        break;
      case GDS_REC.DATATYPE:
      case GDS_REC.TEXTTYPE:
        if (dataLen >= 2) elDatatype = view.getInt16(dataStart, false);
        break;
      case GDS_REC.WIDTH:
        if (dataLen >= 4) {
          elWidth = Math.round(Math.abs(view.getInt32(dataStart, false)) * dbuScaleToNm);
        }
        break;
      case GDS_REC.SNAME:
        elSname = readAscii(dataStart, dataLen);
        break;
      case GDS_REC.STRING:
        elText = readAscii(dataStart, dataLen);
        break;
      case GDS_REC.STRANS:
        if (dataLen >= 2) elStrans = view.getUint16(dataStart, false);
        break;
      case GDS_REC.ANGLE:
        if (dataLen >= 8) elAngle = decodeIbmReal64(view, dataStart);
        break;
      case GDS_REC.COLROW:
        if (dataLen >= 4) {
          elCols = Math.max(1, view.getInt16(dataStart, false));
          elRows = Math.max(1, view.getInt16(dataStart + 2, false));
        }
        break;
      case GDS_REC.XY:
        for (let i = 0; i + 4 <= dataLen; i += 4) {
          elXy.push(Math.round(view.getInt32(dataStart + i, false) * dbuScaleToNm));
        }
        break;
      case GDS_REC.ENDEL:
        if (curCell && curEl) {
          const pts: Point[] = [];
          for (let i = 0; i + 1 < elXy.length; i += 2) {
            pts.push({ x: elXy[i] ?? 0, y: elXy[i + 1] ?? 0 });
          }
          if (curEl === 'BOUNDARY' && pts.length >= 4) {
            const layer = resolveLayer(elLayer, elDatatype);
            if (pointsFormAxisAlignedRect(pts)) {
              const bb = bboxFromPoints(pts);
              if (bb && bb.x2 > bb.x1 && bb.y2 > bb.y1) {
                curCell.shapes.push({ id: `gds_${++seq}`, kind: 'rect', layer, rect: bb });
              }
            } else {
              const ring =
                pts.length > 1 &&
                pts[0]?.x === pts[pts.length - 1]?.x &&
                pts[0]?.y === pts[pts.length - 1]?.y
                  ? pts.slice(0, -1)
                  : pts;
              curCell.shapes.push({
                id: `gds_${++seq}`,
                kind: 'polygon',
                layer,
                polygon: makeManhattanPolygon(ring),
              });
            }
          } else if (curEl === 'PATH' && pts.length >= 2) {
            const layer = resolveLayer(elLayer, elDatatype);
            const fallbackMinW =
              tech.rules.find((r) => r.type === 'minWidth' && r.layer === layer)?.value ?? 230;
            const halfW = Math.max(1, Math.round((elWidth > 0 ? elWidth : fallbackMinW) / 2));
            for (let i = 0; i < pts.length - 1; i++) {
              const pA = pts[i];
              const pB = pts[i + 1];
              if (!pA || !pB) continue;
              curCell.shapes.push({
                id: `gds_${++seq}`,
                kind: 'rect',
                layer,
                rect: makeRect(
                  Math.min(pA.x, pB.x) - halfW,
                  Math.min(pA.y, pB.y) - halfW,
                  Math.max(pA.x, pB.x) + halfW,
                  Math.max(pA.y, pB.y) + halfW,
                ),
              });
            }
          } else if (curEl === 'SREF' && elSname && pts[0]) {
            referenced.add(elSname);
            curCell.instances.push({
              id: `gds_inst_${++seq}`,
              cellName: elSname,
              transform: makeTransform(
                pts[0].x,
                pts[0].y,
                normalizeRotation(elAngle),
                (elStrans & 0x8000) !== 0,
              ),
            });
          } else if (curEl === 'AREF' && elSname && pts.length >= 3 && pts[0] && pts[1] && pts[2]) {
            referenced.add(elSname);
            const colPitchDbu = Math.round(
              Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) / elCols,
            );
            const rowPitchDbu = Math.round(
              Math.hypot(pts[2].x - pts[0].x, pts[2].y - pts[0].y) / elRows,
            );
            const array: InstanceArray = { cols: elCols, rows: elRows, colPitchDbu, rowPitchDbu };
            curCell.instances.push({
              id: `gds_aref_${++seq}`,
              cellName: elSname,
              transform: makeTransform(
                pts[0].x,
                pts[0].y,
                normalizeRotation(elAngle),
                (elStrans & 0x8000) !== 0,
              ),
              array,
            });
          } else if (curEl === 'TEXT' && pts[0]) {
            curCell.labels.push({
              id: `gds_lbl_${++seq}`,
              layer: resolveLayer(elLayer, elDatatype),
              position: pts[0],
              text: elText,
            });
          }
        }
        curEl = null;
        break;
      default:
        break;
    }
    offset += recLen;
  }

  const allCellNames = Object.keys(cells);
  if (allCellNames.length === 0) {
    throw new Error('GDSII stream contained no structures');
  }
  const topCandidate =
    [...allCellNames].reverse().find((n) => !referenced.has(n)) ??
    allCellNames[allCellNames.length - 1] ??
    'TOP';

  return {
    name: libName,
    techName: tech.name,
    topCellName: topCandidate,
    cells,
  };
}
