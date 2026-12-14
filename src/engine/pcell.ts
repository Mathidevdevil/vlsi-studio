/**
 * Parametric CMOS Transistor PCell Generator (zero DOM/React dependencies).
 * Generates DRC-clean single- or multi-finger NMOS/PMOS cells scaled to active PDK.
 */

import { makeRect, type Cell, type Label, type Port, type RectShape, type TechFile } from '../core';

export interface MosPcellParams {
  readonly deviceType: 'nmos' | 'pmos';
  readonly wLambda: number;
  readonly lLambda: number;
  readonly fingers: number;
  readonly includeTap: boolean;
  readonly cellName?: string;
}

export function generateMosPcell(params: MosPcellParams, tech: TechFile): Cell {
  const lam = tech.lambdaNm;
  const wL = Math.max(4, Math.round(params.wLambda));
  const lL = Math.max(2, Math.round(params.lLambda));
  const nf = Math.max(1, Math.min(16, Math.round(params.fingers)));
  const isPmos = params.deviceType === 'pmos';
  const cellName = params.cellName ?? `${isPmos ? 'PMOS' : 'NMOS'}_W${wL}_L${lL}_F${nf}`;

  const shapes: RectShape[] = [];
  const labels: Label[] = [];
  const ports: Port[] = [];
  let seq = 0;
  const d = (valL: number) => Math.round(valL * lam);
  const add = (
    layer: RectShape['layer'],
    x1L: number,
    y1L: number,
    x2L: number,
    y2L: number,
    netName?: string,
  ) => {
    const base: RectShape = {
      id: `${cellName}_${layer}_${++seq}`,
      kind: 'rect',
      layer,
      rect: makeRect(d(x1L), d(y1L), d(x2L), d(y2L)),
    };
    shapes.push(netName ? { ...base, netName } : base);
  };
  const addPort = (
    name: string,
    layer: RectShape['layer'],
    x1L: number,
    y1L: number,
    x2L: number,
    y2L: number,
    direction: Port['direction'],
  ) => {
    const rect = makeRect(d(x1L), d(y1L), d(x2L), d(y2L));
    ports.push({ id: `${cellName}_p_${++seq}`, name, layer, rect, direction });
    labels.push({
      id: `${cellName}_l_${++seq}`,
      layer: 'labels',
      position: { x: Math.round((rect.x1 + rect.x2) / 2), y: Math.round((rect.y1 + rect.y2) / 2) },
      text: name,
    });
  };

  // Layout pitch geometry in lambda: [S pad 4L] + nf * ([gap 2L] + [L] + [gap 2L] + [D/S pad 4L])
  const padW = 4;
  const polyGap = 2;
  const marginX = 4;
  const diffY1 = 10;
  const diffY2 = diffY1 + wL;
  const sdStep = padW + polyGap + lL + polyGap;
  const diffX1 = marginX;
  const diffX2 = marginX + padW + nf * (polyGap + lL + polyGap + padW);
  const tapH = params.includeTap ? 7 : 0;
  const totalW = diffX2 + marginX;
  const totalH = diffY2 + 12 + tapH;

  if (isPmos) {
    add('nwell', 0, 0, totalW, totalH);
  } else {
    add('pwell', 0, 0, totalW, totalH);
  }

  const diffLayer = isPmos ? 'pdiff' : 'ndiff';
  add(diffLayer, diffX1, diffY1, diffX2, diffY2);

  // Poly gates + shared top poly bridge
  const polyCenters: number[] = [];
  for (let f = 0; f < nf; f++) {
    const gx1 = diffX1 + padW + polyGap + f * sdStep;
    const gx2 = gx1 + lL;
    polyCenters.push((gx1 + gx2) / 2);
    add('poly', gx1, diffY1 - 2, gx2, diffY2 + 3, 'G');
  }
  if (polyCenters.length > 0) {
    const gxStart = diffX1 + padW + polyGap;
    const gxEnd = diffX1 + padW + polyGap + (nf - 1) * sdStep + lL;
    add('poly', gxStart, diffY2 + 2, gxEnd, diffY2 + 5, 'G');
    addPort('G', 'poly', gxStart, diffY2 + 2, gxEnd, diffY2 + 5, 'input');
  }

  // Interdigitated Source & Drain contacts + Metal1 straps (3L gap between S & D buses)
  const midY = Math.round((diffY1 + diffY2) / 2);
  for (let sIdx = 0; sIdx <= nf; sIdx++) {
    const sx1 = diffX1 + sIdx * sdStep;
    const cx = sx1 + 2;
    const isSource = sIdx % 2 === 0;
    const net = isSource ? 'S' : 'D';
    add('contact', cx - 1, midY - 1, cx + 1, midY + 1, net);
    add('metal1', sx1, diffY1, sx1 + padW, diffY2, net);
    if (nf > 1) {
      if (isSource) {
        add('metal1', sx1, diffY1 - 7, sx1 + padW, diffY2, net);
      } else {
        add('metal1', sx1, diffY1, sx1 + padW, diffY2 + 10, net);
      }
    }
  }

  if (nf === 1) {
    addPort('S', 'metal1', diffX1, diffY1, diffX1 + padW, diffY2, 'inout');
    addPort('D', 'metal1', diffX1 + sdStep, diffY1, diffX1 + sdStep + padW, diffY2, 'inout');
  } else {
    add('metal1', diffX1, diffY1 - 7, diffX2, diffY1 - 3, 'S');
    addPort('S', 'metal1', diffX1, diffY1 - 7, diffX2, diffY1 - 3, 'inout');
    add('metal1', diffX1, diffY2 + 6, diffX2, diffY2 + 10, 'D');
    addPort('D', 'metal1', diffX1, diffY2 + 6, diffX2, diffY2 + 10, 'inout');
  }

  if (params.includeTap) {
    const tapLayer = isPmos ? 'ndiff' : 'pdiff';
    const tapY = totalH - 6;
    // Place well tap safely outside N-Well edge or inside matching substrate
    if (!isPmos) {
      add(tapLayer, diffX1, tapY, diffX1 + 6, tapY + 4, 'B');
      add('contact', diffX1 + 2, tapY + 1, diffX1 + 4, tapY + 3, 'B');
      add('metal1', diffX1 + 1, tapY, diffX1 + 5, tapY + 4, 'B');
      addPort('B', 'metal1', diffX1 + 1, tapY, diffX1 + 5, tapY + 4, 'power');
    } else {
      add('metal1', diffX1, totalH - 4, diffX2, totalH - 1, 'B');
      addPort('B', 'metal1', diffX1, totalH - 4, diffX2, totalH - 1, 'power');
    }
  }

  return { name: cellName, shapes, instances: [], labels, ports, revision: 0 };
}
