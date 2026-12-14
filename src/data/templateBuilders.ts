import {
  makeRect,
  type Cell,
  type Label,
  type Port,
  type PortDirection,
  type RectShape,
} from '../core';
import type { LayerId } from '../core/layers';

export interface LamBuilder {
  readonly lam: number;
  rect(layer: LayerId, x1L: number, y1L: number, x2L: number, y2L: number, netName?: string): void;
  contact(cxL: number, cyL: number, netName?: string): void;
  via1(cxL: number, cyL: number, netName?: string): void;
  port(
    name: string,
    layer: LayerId,
    x1L: number,
    y1L: number,
    x2L: number,
    y2L: number,
    direction: PortDirection,
  ): void;
  build(): Cell;
}

export function createLamBuilder(cellName: string, lambdaNm: number): LamBuilder {
  const shapes: RectShape[] = [];
  const labels: Label[] = [];
  const ports: Port[] = [];
  let seq = 0;
  const d = (l: number) => Math.round(l * lambdaNm);
  const nextId = (p: string) => `${cellName}_${p}_${++seq}`;

  return {
    lam: lambdaNm,
    rect(layer, x1L, y1L, x2L, y2L, netName) {
      const base: RectShape = {
        id: nextId(layer),
        kind: 'rect',
        layer,
        rect: makeRect(d(x1L), d(y1L), d(x2L), d(y2L)),
      };
      shapes.push(netName ? { ...base, netName } : base);
    },
    contact(cxL, cyL, netName) {
      this.rect('contact', cxL - 1, cyL - 1, cxL + 1, cyL + 1, netName);
    },
    via1(cxL, cyL, netName) {
      this.rect('via1', cxL - 1, cyL - 1, cxL + 1, cyL + 1, netName);
    },
    port(name, layer, x1L, y1L, x2L, y2L, direction) {
      const rect = makeRect(d(x1L), d(y1L), d(x2L), d(y2L));
      ports.push({ id: nextId('prt'), name, layer, rect, direction });
      labels.push({
        id: nextId('lbl'),
        layer: 'labels',
        position: {
          x: Math.round((rect.x1 + rect.x2) / 2),
          y: Math.round((rect.y1 + rect.y2) / 2),
        },
        text: name,
      });
    },
    build() {
      return { name: cellName, shapes, instances: [], labels, ports, revision: 0 };
    },
  };
}

export function addRails(b: LamBuilder, wL: number, hL = 48): void {
  b.rect('pwell', 0, 0, wL, hL / 2);
  b.rect('nwell', 0, hL / 2, wL, hL);
  b.rect('metal1', 0, 0, wL, 4, 'VSS');
  b.rect('metal1', 0, hL - 4, wL, hL, 'VDD');
  b.port('VSS', 'metal1', 0, 0, wL, 4, 'power');
  b.port('VDD', 'metal1', 0, hL - 4, wL, hL, 'power');
}

export function buildSingleNmosCell(lam: number): Cell {
  const b = createLamBuilder('NMOS_TEST', lam);
  b.rect('pwell', 0, 0, 22, 22);
  b.rect('ndiff', 4, 7, 18, 15);
  b.rect('poly', 10, 4, 12, 18, 'G');
  b.rect('poly', 9, 18, 13, 21, 'G');
  b.port('G', 'poly', 9, 18, 13, 21, 'input');
  b.contact(6, 11, 'S');
  b.rect('metal1', 4, 9, 8, 13, 'S');
  b.port('S', 'metal1', 4, 9, 8, 13, 'inout');
  b.contact(16, 11, 'D');
  b.rect('metal1', 14, 9, 18, 13, 'D');
  b.port('D', 'metal1', 14, 9, 18, 13, 'inout');
  return b.build();
}

export function buildInvX1Cell(lam: number): Cell {
  const b = createLamBuilder('INV_X1', lam);
  addRails(b, 22, 48);
  b.rect('ndiff', 4, 8, 18, 16);
  b.rect('pdiff', 4, 30, 18, 40);
  b.rect('poly', 10, 6, 12, 42, 'A');
  b.rect('poly', 6, 21, 12, 25, 'A');
  b.contact(8, 23, 'A');
  b.rect('metal1', 6, 21, 10, 25, 'A');
  b.port('A', 'metal1', 6, 21, 10, 25, 'input');
  b.contact(6, 12, 'VSS');
  b.rect('metal1', 4, 0, 8, 14, 'VSS');
  b.contact(6, 35, 'VDD');
  b.rect('metal1', 4, 33, 8, 48, 'VDD');
  b.contact(16, 12, 'Y');
  b.contact(16, 35, 'Y');
  b.rect('metal1', 14, 10, 18, 37, 'Y');
  b.port('Y', 'metal1', 14, 10, 18, 37, 'output');
  return b.build();
}

export function buildNand2X1Cell(lam: number): Cell {
  const b = createLamBuilder('NAND2_X1', lam);
  addRails(b, 30, 48);
  b.rect('ndiff', 4, 8, 26, 16);
  b.rect('pdiff', 4, 30, 26, 40);
  b.rect('poly', 10, 6, 12, 42, 'A');
  b.rect('poly', 18, 6, 20, 42, 'B');
  b.rect('poly', 6, 21, 12, 25, 'A');
  b.contact(8, 23, 'A');
  b.rect('metal1', 6, 21, 10, 25, 'A');
  b.port('A', 'metal1', 6, 21, 10, 25, 'input');
  b.rect('poly', 18, 21, 24, 25, 'B');
  b.contact(22, 23, 'B');
  b.rect('metal1', 20, 21, 24, 25, 'B');
  b.port('B', 'metal1', 20, 21, 24, 25, 'input');
  b.contact(6, 12, 'VSS');
  b.rect('metal1', 4, 0, 8, 14, 'VSS');
  b.contact(6, 35, 'VDD');
  b.rect('metal1', 4, 33, 8, 48, 'VDD');
  b.contact(24, 35, 'VDD');
  b.rect('metal1', 22, 33, 26, 48, 'VDD');
  b.contact(24, 12, 'Y');
  b.contact(15, 35, 'Y');
  b.rect('metal1', 13, 10, 17, 37, 'Y');
  b.rect('metal1', 13, 10, 26, 14, 'Y');
  b.port('Y', 'metal1', 13, 10, 17, 37, 'output');
  return b.build();
}

export function buildSram6tCell(lam: number): Cell {
  const b = createLamBuilder('SRAM_6T', lam);
  addRails(b, 40, 48);
  b.rect('ndiff', 4, 8, 36, 16);
  b.rect('pdiff', 9, 30, 31, 40);
  b.rect('poly', 13, 6, 15, 42, 'QB');
  b.rect('poly', 25, 6, 27, 42, 'Q');
  b.rect('poly', 7, 6, 9, 22, 'WL');
  b.rect('poly', 31, 6, 33, 22, 'WL');
  b.rect('metal2', 0, 19, 40, 22, 'WL');
  b.port('WL', 'metal2', 0, 19, 40, 22, 'input');
  b.contact(5, 12, 'BL');
  b.rect('metal1', 3, 10, 7, 24, 'BL');
  b.port('BL', 'metal1', 3, 10, 7, 24, 'inout');
  b.contact(35, 12, 'BLB');
  b.rect('metal1', 33, 10, 37, 24, 'BLB');
  b.port('BLB', 'metal1', 33, 10, 37, 24, 'inout');
  b.contact(20, 12, 'Q');
  b.contact(20, 35, 'Q');
  b.rect('metal1', 18, 10, 22, 37, 'Q');
  b.port('Q', 'metal1', 18, 10, 22, 37, 'output');
  b.contact(11, 35, 'VDD');
  b.rect('metal1', 9, 33, 13, 48, 'VDD');
  b.contact(29, 2, 'VSS');
  return b.build();
}

export function buildCurrentMirrorCell(lam: number): Cell {
  const b = createLamBuilder('CURR_MIRROR_1_2', lam);
  b.rect('pwell', 0, 0, 42, 28);
  b.rect('metal1', 0, 0, 42, 4, 'VSS');
  b.port('VSS', 'metal1', 0, 0, 42, 4, 'power');
  b.rect('ndiff', 4, 8, 16, 18);
  b.rect('ndiff', 20, 8, 38, 18);
  b.rect('poly', 9, 6, 11, 23, 'VBIAS');
  b.rect('poly', 25, 6, 27, 23, 'VBIAS');
  b.rect('poly', 31, 6, 33, 23, 'VBIAS');
  b.rect('poly', 9, 21, 33, 23, 'VBIAS');
  b.contact(6, 13, 'VSS');
  b.rect('metal1', 4, 0, 8, 15, 'VSS');
  b.contact(14, 13, 'IREF');
  b.rect('metal1', 12, 11, 16, 24, 'IREF');
  b.rect('metal1', 10, 21, 16, 25, 'IREF');
  b.port('IREF', 'metal1', 12, 11, 16, 25, 'input');
  b.contact(22, 13, 'VSS');
  b.rect('metal1', 20, 0, 24, 15, 'VSS');
  b.contact(29, 13, 'IOUT');
  b.contact(35, 13, 'IOUT');
  b.rect('metal1', 27, 11, 37, 15, 'IOUT');
  b.port('IOUT', 'metal1', 27, 11, 37, 15, 'output');
  return b.build();
}

export function buildDiffOta5tCell(lam: number): Cell {
  const b = createLamBuilder('DIFF_OTA_5T', lam);
  addRails(b, 48, 52);
  b.rect('ndiff', 18, 7, 30, 14); // Tail Mtail
  b.rect('ndiff', 6, 17, 20, 24); // M1 INP
  b.rect('ndiff', 28, 17, 42, 24); // M2 INN
  b.rect('pdiff', 6, 34, 20, 42); // MP1
  b.rect('pdiff', 28, 34, 42, 42); // MP2
  b.rect('poly', 23, 5, 25, 16, 'VTAIL');
  b.port('VTAIL', 'poly', 23, 5, 25, 16, 'input');
  b.rect('poly', 12, 15, 14, 26, 'INP');
  b.port('INP', 'poly', 12, 15, 14, 26, 'input');
  b.rect('poly', 34, 15, 36, 26, 'INN');
  b.port('INN', 'poly', 34, 15, 36, 26, 'input');
  b.rect('poly', 12, 32, 14, 44, 'VMIR');
  b.rect('poly', 34, 32, 36, 44, 'VMIR');
  b.rect('poly', 12, 42, 36, 44, 'VMIR');
  b.contact(20, 10, 'VSS');
  b.rect('metal1', 18, 0, 22, 12, 'VSS');
  b.contact(8, 38, 'VDD');
  b.rect('metal1', 6, 36, 10, 52, 'VDD');
  b.contact(40, 38, 'VDD');
  b.rect('metal1', 38, 36, 42, 52, 'VDD');
  b.contact(30, 20, 'OUT');
  b.contact(30, 38, 'OUT');
  b.rect('metal1', 28, 18, 32, 40, 'OUT');
  b.port('OUT', 'metal1', 28, 18, 32, 40, 'output');
  return b.build();
}

export function buildMillerOpampCell(lam: number): Cell {
  const b = createLamBuilder('MILLER_OPAMP', lam);
  const ota = buildDiffOta5tCell(lam);
  for (const s of ota.shapes) {
    if (s.kind === 'rect') {
      const { x1, y1, x2, y2 } = s.rect;
      b.rect(s.layer, x1 / lam, y1 / lam, x2 / lam, y2 / lam, s.netName);
    }
  }
  // Stage 2 CS output stage + MIM Cap (M1/M2) + Poly resistor
  b.rect('pwell', 48, 0, 82, 26);
  b.rect('nwell', 48, 26, 82, 52);
  b.rect('metal1', 48, 0, 82, 4, 'VSS');
  b.rect('metal1', 48, 48, 82, 52, 'VDD');
  b.rect('ndiff', 52, 8, 66, 16);
  b.rect('pdiff', 52, 34, 66, 42);
  b.rect('poly', 58, 6, 60, 44, 'OUT');
  b.contact(64, 12, 'VOUT');
  b.contact(64, 38, 'VOUT');
  b.rect('metal1', 62, 10, 66, 40, 'VOUT');
  b.port('VOUT', 'metal1', 62, 10, 66, 40, 'output');
  // Compensation Capacitor (M1 bottom plate + M2 top plate) & Poly resistor
  b.rect('metal1', 68, 20, 80, 34, 'OUT');
  b.rect('metal2', 68, 20, 80, 34, 'VOUT');
  b.rect('poly', 70, 8, 78, 11, 'RCOMP');
  return b.build();
}
