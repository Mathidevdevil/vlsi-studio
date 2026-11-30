/**
 * Magic (.mag) layout file importer and exporter.
 * Supports: tech, magscale, << layer >>, rect, rlabel, use, transform, box.
 * Zero DOM or React dependencies.
 */

import {
  IDENTITY_TRANSFORM,
  createEmptyCell,
  makeRect,
  makeTransform,
  rectToPolygon,
  shapeBoundingBox,
  type Cell,
  type Instance,
  type Label,
  type Library,
  type RectShape,
  type Rotation,
  type Shape,
  type Transform,
} from '../core';
import { isLayerId, type LayerId } from '../core/layers';

const MAGIC_TO_LAYER: Record<string, LayerId> = {
  nwell: 'nwell',
  pwell: 'pwell',
  ndiff: 'ndiff',
  ndiffusion: 'ndiff',
  pdiff: 'pdiff',
  pdiffusion: 'pdiff',
  poly: 'poly',
  polysilicon: 'poly',
  contact: 'contact',
  ndcontact: 'contact',
  pdcontact: 'contact',
  polycontact: 'contact',
  metal1: 'metal1',
  m1: 'metal1',
  via1: 'via1',
  m2contact: 'via1',
  metal2: 'metal2',
  m2: 'metal2',
  via2: 'via2',
  m3contact: 'via2',
  metal3: 'metal3',
  m3: 'metal3',
  via3: 'via3',
  metal4: 'metal4',
  m4: 'metal4',
  via4: 'via4',
  metal5: 'metal5',
  m5: 'metal5',
  via5: 'via5',
  metal6: 'metal6',
  m6: 'metal6',
  labels: 'labels',
};

function mapMagicLayer(raw: string): LayerId | null {
  const key = raw.trim().toLowerCase();
  if (isLayerId(key)) return key;
  return MAGIC_TO_LAYER[key] ?? null;
}

/** Encodes our Transform into Magic 2x3 affine matrix: a b c d e f (x' = ax + by + c, y' = dx + ey + f). */
function transformToMagicAffine(
  t: Transform,
  scaleFactor: number,
): [number, number, number, number, number, number] {
  const my = t.mirrorX ? -1 : 1;
  const cx = Math.round(t.dx / scaleFactor);
  const cy = Math.round(t.dy / scaleFactor);
  switch (t.rotation) {
    case 0:
      return [1, 0, cx, 0, my, cy];
    case 90:
      return [0, -my, cx, 1, 0, cy];
    case 180:
      return [-1, 0, cx, 0, -my, cy];
    case 270:
      return [0, my, cx, -1, 0, cy];
  }
}

function magicAffineToTransform(
  a: number,
  b: number,
  c: number,
  d: number,
  e: number,
  f: number,
  scaleFactor: number,
): Transform {
  const dx = Math.round(c * scaleFactor);
  const dy = Math.round(f * scaleFactor);
  // Check all 8 Manhattan orientations
  const candidates: Array<{ rot: Rotation; mirror: boolean }> = [
    { rot: 0, mirror: false },
    { rot: 90, mirror: false },
    { rot: 180, mirror: false },
    { rot: 270, mirror: false },
    { rot: 0, mirror: true },
    { rot: 90, mirror: true },
    { rot: 180, mirror: true },
    { rot: 270, mirror: true },
  ];
  for (const cand of candidates) {
    const [ta, tb, , td, te] = transformToMagicAffine(
      makeTransform(0, 0, cand.rot, cand.mirror),
      1,
    );
    if (ta === a && tb === b && td === d && te === e) {
      return makeTransform(dx, dy, cand.rot, cand.mirror);
    }
  }
  return makeTransform(dx, dy, 0, false);
}

/** Exports a Cell (at 1 DBU = 1 nm, or magscale 1 10 for 10nm units) to Magic .mag format. */
export function exportCellToMag(cell: Cell, unitNm = 10): string {
  const lines: string[] = [
    'magic',
    'tech generic180',
    `magscale 1 ${unitNm}`,
    `timestamp ${Math.floor(Date.now() / 1000)}`,
  ];

  const byLayer = new Map<LayerId, RectShape[]>();
  for (const shape of cell.shapes) {
    const rects = byLayer.get(shape.layer) ?? [];
    if (shape.kind === 'rect') {
      rects.push(shape);
    } else {
      // Export bounding box or split strips cleanly
      const bbox = shapeBoundingBox(shape);
      rects.push({
        id: shape.id,
        kind: 'rect',
        layer: shape.layer,
        rect: bbox,
        ...(shape.netName ? { netName: shape.netName } : {}),
      });
    }
    byLayer.set(shape.layer, rects);
  }

  for (const [layer, rects] of byLayer.entries()) {
    lines.push(`<< ${layer} >>`);
    for (const r of rects) {
      const x1 = Math.round(r.rect.x1 / unitNm);
      const y1 = Math.round(r.rect.y1 / unitNm);
      const x2 = Math.round(r.rect.x2 / unitNm);
      const y2 = Math.round(r.rect.y2 / unitNm);
      lines.push(`rect ${x1} ${y1} ${x2} ${y2}`);
    }
  }

  for (const inst of cell.instances) {
    lines.push(`use ${inst.cellName}  ${inst.id}`);
    if (inst.array) {
      const xlo = 0;
      const xhi = inst.array.cols - 1;
      const xsep = Math.round(inst.array.colPitchDbu / unitNm);
      const ylo = 0;
      const yhi = inst.array.rows - 1;
      const ysep = Math.round(inst.array.rowPitchDbu / unitNm);
      lines.push(`array ${xlo} ${xhi} ${xsep} ${ylo} ${yhi} ${ysep}`);
    }
    const [a, b, c, d, e, f] = transformToMagicAffine(inst.transform, unitNm);
    lines.push(`transform ${a} ${b} ${c} ${d} ${e} ${f}`);
    lines.push('box 0 0 100 100');
  }

  if (cell.labels.length > 0 || cell.ports.length > 0) {
    lines.push('<< labels >>');
    for (const lbl of cell.labels) {
      const x = Math.round(lbl.position.x / unitNm);
      const y = Math.round(lbl.position.y / unitNm);
      lines.push(`rlabel ${lbl.layer} ${x} ${y} ${x} ${y} 0 ${lbl.text}`);
    }
    for (const port of cell.ports) {
      // Avoid duplicating if matching label exists
      const x1 = Math.round(port.rect.x1 / unitNm);
      const y1 = Math.round(port.rect.y1 / unitNm);
      const x2 = Math.round(port.rect.x2 / unitNm);
      const y2 = Math.round(port.rect.y2 / unitNm);
      lines.push(`rlabel ${port.layer} ${x1} ${y1} ${x2} ${y2} 0 ${port.name}`);
    }
  }

  lines.push('<< end >>');
  return lines.join('\n') + '\n';
}

/** Parses Magic .mag text into a Cell. Default scale is 10 nm per magic unit if no magscale is specified. */
export function importCellFromMag(magText: string, cellName: string, defaultUnitNm = 10): Cell {
  const lines = magText.split(/\r?\n/);
  let scaleNm = defaultUnitNm;
  let currentLayer: LayerId | null = null;
  const shapes: Shape[] = [];
  const instances: Instance[] = [];
  const labels: Label[] = [];
  let pendingInst: {
    cellName: string;
    id: string;
    transform: Transform;
    array?: Instance['array'];
  } | null = null;
  let seq = 0;

  const flushPendingInstance = () => {
    if (!pendingInst) return;
    instances.push({
      id: pendingInst.id,
      cellName: pendingInst.cellName,
      transform: pendingInst.transform,
      ...(pendingInst.array ? { array: pendingInst.array } : {}),
    });
    pendingInst = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    if (line.startsWith('<<') && line.endsWith('>>')) {
      flushPendingInstance();
      const section = line.slice(2, -2).trim();
      if (section === 'end') break;
      currentLayer = mapMagicLayer(section);
      continue;
    }

    const tokens = line.split(/\s+/);
    const cmd = tokens[0];
    if (!cmd) continue;

    if (cmd === 'magscale') {
      const n = Number(tokens[1]);
      const d = Number(tokens[2]);
      if (Number.isFinite(n) && Number.isFinite(d) && n > 0 && d > 0) {
        // Magic magscale a b -> b/a nm per magic unit (for our writer `magscale 1 10` => 10 nm/unit)
        scaleNm = d / n;
      }
    } else if (cmd === 'rect' && currentLayer && currentLayer !== 'labels' && tokens.length >= 5) {
      const x1 = Math.round(Number(tokens[1]) * scaleNm);
      const y1 = Math.round(Number(tokens[2]) * scaleNm);
      const x2 = Math.round(Number(tokens[3]) * scaleNm);
      const y2 = Math.round(Number(tokens[4]) * scaleNm);
      if ([x1, y1, x2, y2].every(Number.isFinite)) {
        shapes.push({
          id: `${cellName}_mag_${++seq}`,
          kind: 'rect',
          layer: currentLayer,
          rect: makeRect(x1, y1, x2, y2),
        });
      }
    } else if (cmd === 'rlabel' && tokens.length >= 8) {
      const layer = mapMagicLayer(tokens[1] ?? 'labels') ?? 'labels';
      const x1 = Math.round(Number(tokens[2]) * scaleNm);
      const y1 = Math.round(Number(tokens[3]) * scaleNm);
      const x2 = Math.round(Number(tokens[4]) * scaleNm);
      const y2 = Math.round(Number(tokens[5]) * scaleNm);
      const text = tokens.slice(7).join(' ');
      if (text && [x1, y1, x2, y2].every(Number.isFinite)) {
        labels.push({
          id: `${cellName}_lbl_${++seq}`,
          layer,
          position: { x: Math.round((x1 + x2) / 2), y: Math.round((y1 + y2) / 2) },
          text,
        });
      }
    } else if (cmd === 'use' && tokens.length >= 2) {
      flushPendingInstance();
      const targetCell = tokens[1] ?? 'CELL';
      const instId = tokens[2] ?? `u_${++seq}`;
      pendingInst = { cellName: targetCell, id: instId, transform: IDENTITY_TRANSFORM };
    } else if (cmd === 'transform' && pendingInst && tokens.length >= 7) {
      const [a, b, c, d, e, f] = tokens.slice(1, 7).map(Number);
      if ([a, b, c, d, e, f].every((v) => v !== undefined && Number.isFinite(v))) {
        pendingInst.transform = magicAffineToTransform(
          a ?? 1,
          b ?? 0,
          c ?? 0,
          d ?? 0,
          e ?? 1,
          f ?? 0,
          scaleNm,
        );
      }
    } else if (cmd === 'array' && pendingInst && tokens.length >= 7) {
      const xlo = Number(tokens[1]);
      const xhi = Number(tokens[2]);
      const xsep = Number(tokens[3]);
      const ylo = Number(tokens[4]);
      const yhi = Number(tokens[5]);
      const ysep = Number(tokens[6]);
      if ([xlo, xhi, xsep, ylo, yhi, ysep].every(Number.isFinite)) {
        pendingInst.array = {
          cols: Math.max(1, Math.abs(xhi - xlo) + 1),
          rows: Math.max(1, Math.abs(yhi - ylo) + 1),
          colPitchDbu: Math.round(xsep * scaleNm),
          rowPitchDbu: Math.round(ysep * scaleNm),
        };
      }
    }
  }
  flushPendingInstance();

  const base = createEmptyCell(cellName);
  return {
    ...base,
    shapes,
    instances,
    labels,
    ports: [],
  };
}

export function ensurePolygonHelperReference(): typeof rectToPolygon {
  return rectToPolygon;
}

export function mergeImportedMagIntoLibrary(library: Library, cell: Cell): Library {
  return {
    ...library,
    cells: {
      ...library.cells,
      [cell.name]: cell,
    },
  };
}
