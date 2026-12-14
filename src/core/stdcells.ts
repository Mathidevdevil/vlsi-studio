/**
 * Built-in generic 180nm-style CMOS standard cells: INV, NAND2, NOR2, TGATE.
 * All coordinates are integer DBU (1 DBU = 1 nm) and obey DEFAULT_TECH design rules.
 */

import type { Cell, Label, Library, Port, PortDirection, RectShape } from './cell';
import { IDENTITY_TRANSFORM, makeRect, makeTransform } from './geometry';
import type { LayerId } from './layers';
import { DEFAULT_TECH } from './tech';

const CELL_HEIGHT = 4600;
const WELL_SPLIT_Y = 2300;
const VSS_RAIL_TOP = 400;
const VDD_RAIL_BOTTOM = 4200;

interface CellBuilder {
  rect(layer: LayerId, x1: number, y1: number, x2: number, y2: number, netName?: string): void;
  contact(x1: number, y1: number, netName?: string): void;
  port(
    name: string,
    layer: LayerId,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    direction: PortDirection,
  ): void;
  build(): Cell;
}

function createBuilder(cellName: string): CellBuilder {
  const shapes: RectShape[] = [];
  const labels: Label[] = [];
  const ports: Port[] = [];
  let seq = 0;
  const nextId = (prefix: string): string => `${cellName}_${prefix}_${++seq}`;

  return {
    rect(layer, x1, y1, x2, y2, netName) {
      const base: RectShape = {
        id: nextId(layer),
        kind: 'rect',
        layer,
        rect: makeRect(x1, y1, x2, y2),
      };
      shapes.push(netName ? { ...base, netName } : base);
    },
    contact(x1, y1, netName) {
      this.rect('contact', x1, y1, x1 + 220, y1 + 220, netName);
    },
    port(name, layer, x1, y1, x2, y2, direction) {
      const rect = makeRect(x1, y1, x2, y2);
      ports.push({
        id: nextId('port'),
        name,
        layer,
        rect,
        direction,
      });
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
      return {
        name: cellName,
        shapes,
        instances: [],
        labels,
        ports,
        revision: 0,
      };
    },
  };
}

function addBaseRailsAndWells(b: CellBuilder, width: number): void {
  b.rect('pwell', 0, 0, width, WELL_SPLIT_Y);
  b.rect('nwell', 0, WELL_SPLIT_Y, width, CELL_HEIGHT);

  b.rect('metal1', 0, 0, width, VSS_RAIL_TOP, 'VSS');
  b.rect('metal1', 0, VDD_RAIL_BOTTOM, width, CELL_HEIGHT, 'VDD');

  b.port('VSS', 'metal1', 0, 0, width, VSS_RAIL_TOP, 'power');
  b.port('VDD', 'metal1', 0, VDD_RAIL_BOTTOM, width, CELL_HEIGHT, 'power');

  // Substrate / well tap contacts under rails
  b.contact(500, 90, 'VSS');
  b.contact(500, 4290, 'VDD');
}

/** CMOS Inverter (INV): Y = ~A */
export function buildInvCell(): Cell {
  const width = 2150;
  const b = createBuilder('INV');
  addBaseRailsAndWells(b, width);

  // Active diffusions (400..1730 gives >= 400nm well enclosure on left/right)
  b.rect('ndiff', 400, 700, 1730, 1500);
  b.rect('pdiff', 400, 2900, 1730, 3900);

  // Poly gate + flush-right input pad A
  b.rect('poly', 900, 480, 1080, 4120, 'A');
  b.rect('poly', 660, 1990, 1080, 2410, 'A');
  b.contact(760, 2090, 'A');
  b.rect('metal1', 670, 2000, 1070, 2400, 'A');
  b.port('A', 'metal1', 670, 2000, 1070, 2400, 'input');

  // Source contacts & rail straps
  b.contact(500, 990, 'VSS');
  b.rect('metal1', 410, 0, 810, 1300, 'VSS');
  b.contact(500, 3290, 'VDD');
  b.rect('metal1', 410, 3200, 810, CELL_HEIGHT, 'VDD');

  // Drain contacts & output Y
  b.contact(1410, 990, 'Y');
  b.contact(1410, 3290, 'Y');
  b.rect('metal1', 1320, 900, 1720, 3600, 'Y');
  b.port('Y', 'metal1', 1320, 900, 1720, 3600, 'output');

  return b.build();
}

/** CMOS 2-input NAND (NAND2): Y = ~(A & B) */
export function buildNand2Cell(): Cell {
  const width = 3000;
  const b = createBuilder('NAND2');
  addBaseRailsAndWells(b, width);

  // Active diffusions (series NMOS, parallel PMOS)
  b.rect('ndiff', 400, 700, 2590, 1500);
  b.rect('pdiff', 400, 2900, 2590, 3900);

  // Poly gate A + flush-right input pad A
  b.rect('poly', 900, 480, 1080, 4120, 'A');
  b.rect('poly', 660, 1840, 1080, 2260, 'A');
  b.contact(760, 1940, 'A');
  b.rect('metal1', 670, 1850, 1070, 2250, 'A');
  b.port('A', 'metal1', 670, 1850, 1070, 2250, 'input');

  // Poly gate B + flush-right input pad B
  b.rect('poly', 1640, 480, 1820, 4120, 'B');
  b.rect('poly', 1400, 1750, 1820, 2170, 'B');
  b.contact(1500, 1850, 'B');
  b.rect('metal1', 1410, 1760, 1810, 2160, 'B');
  b.port('B', 'metal1', 1410, 1760, 1810, 2160, 'input');

  // Left source contacts (VSS on NMOS, VDD on PMOS)
  b.contact(500, 990, 'VSS');
  b.rect('metal1', 410, 0, 810, 1300, 'VSS');
  b.contact(500, 3290, 'VDD');
  b.rect('metal1', 410, 3200, 810, CELL_HEIGHT, 'VDD');

  // Right contacts (Y on NMOS drain, VDD on second PMOS source)
  b.contact(2270, 990, 'Y');
  b.contact(2270, 3290, 'VDD');
  b.rect('metal1', 2180, 3200, 2580, CELL_HEIGHT, 'VDD');

  // Middle PMOS drain contact (Y) + routing to NMOS drain Y
  b.contact(1250, 3290, 'Y');
  b.rect('metal1', 1160, 2650, 1560, 3600, 'Y');
  b.rect('metal1', 1160, 2650, 2580, 2900, 'Y');
  b.rect('metal1', 2180, 900, 2580, 2900, 'Y');
  b.port('Y', 'metal1', 2180, 900, 2580, 2900, 'output');

  return b.build();
}

/** CMOS 2-input NOR (NOR2): Y = ~(A | B) */
export function buildNor2Cell(): Cell {
  const width = 3000;
  const b = createBuilder('NOR2');
  addBaseRailsAndWells(b, width);

  // Active diffusions (parallel NMOS, series PMOS)
  b.rect('ndiff', 400, 700, 2590, 1500);
  b.rect('pdiff', 400, 2900, 2590, 3900);

  // Poly gate A + flush-right input pad A
  b.rect('poly', 900, 480, 1080, 4120, 'A');
  b.rect('poly', 660, 1890, 1080, 2310, 'A');
  b.contact(760, 1990, 'A');
  b.rect('metal1', 670, 1900, 1070, 2300, 'A');
  b.port('A', 'metal1', 670, 1900, 1070, 2300, 'input');

  // Poly gate B + flush-right input pad B
  b.rect('poly', 1640, 480, 1820, 4120, 'B');
  b.rect('poly', 1400, 1890, 1820, 2310, 'B');
  b.contact(1500, 1990, 'B');
  b.rect('metal1', 1410, 1900, 1810, 2300, 'B');
  b.port('B', 'metal1', 1410, 1900, 1810, 2300, 'input');

  // Left source contacts (VSS on NMOS, VDD on PMOS)
  b.contact(500, 990, 'VSS');
  b.rect('metal1', 410, 0, 810, 1300, 'VSS');
  b.contact(500, 3290, 'VDD');
  b.rect('metal1', 410, 3200, 810, CELL_HEIGHT, 'VDD');

  // Right contacts (VSS on second NMOS source, Y on PMOS drain)
  b.contact(2270, 850, 'VSS');
  b.rect('metal1', 2180, 0, 2580, 1160, 'VSS');
  b.contact(2270, 3290, 'Y');

  // Middle NMOS drain contact (Y) + routing to PMOS drain Y
  b.contact(1250, 990, 'Y');
  b.rect('metal1', 1160, 900, 1560, 1650, 'Y');
  b.rect('metal1', 1160, 1400, 2580, 1650, 'Y');
  b.rect('metal1', 2180, 1400, 2580, 3600, 'Y');
  b.port('Y', 'metal1', 2180, 1400, 2580, 3600, 'output');

  return b.build();
}

/** CMOS Transmission Gate (TGATE): passes A <-> B when EN=1, ENB=0 */
export function buildTgateCell(): Cell {
  const width = 2700;
  const b = createBuilder('TGATE');
  addBaseRailsAndWells(b, width);

  // Active diffusions (400..2300 gives >= 400nm well enclosure on left/right)
  b.rect('ndiff', 400, 700, 2300, 1500);
  b.rect('pdiff', 400, 2900, 2300, 3900);

  // Split poly gates: EN for NMOS, ENB for PMOS (flush-left pads)
  b.rect('poly', 1160, 480, 1340, 1720, 'EN');
  b.rect('poly', 1160, 1720, 1580, 2140, 'EN');
  b.contact(1260, 1820, 'EN');
  b.rect('metal1', 1170, 1730, 1570, 2130, 'EN');
  b.port('EN', 'metal1', 1170, 1730, 1570, 2130, 'input');

  b.rect('poly', 1160, 2680, 1340, 4120, 'ENB');
  b.rect('poly', 1160, 2460, 1580, 2880, 'ENB');
  b.contact(1260, 2560, 'ENB');
  b.rect('metal1', 1170, 2470, 1570, 2870, 'ENB');
  b.port('ENB', 'metal1', 1170, 2470, 1570, 2870, 'input');

  // Terminal A (left)
  b.contact(500, 990, 'A');
  b.contact(500, 3290, 'A');
  b.rect('metal1', 410, 900, 810, 3600, 'A');
  b.port('A', 'metal1', 410, 900, 810, 3600, 'inout');

  // Terminal B (right)
  b.contact(1940, 990, 'B');
  b.contact(1940, 3290, 'B');
  b.rect('metal1', 1850, 900, 2250, 3600, 'B');
  b.port('B', 'metal1', 1850, 900, 2250, 3600, 'inout');

  return b.build();
}

export function createDefaultLibrary(): Library {
  const inv = buildInvCell();
  const nand2 = buildNand2Cell();
  const nor2 = buildNor2Cell();
  const tgate = buildTgateCell();

  const top: Cell = {
    name: 'TOP',
    shapes: [],
    instances: [
      {
        id: 'u_inv',
        cellName: 'INV',
        transform: IDENTITY_TRANSFORM,
      },
      {
        id: 'u_nand2',
        cellName: 'NAND2',
        transform: makeTransform(2150, 0, 0, false),
      },
    ],
    labels: [],
    ports: [],
    revision: 0,
  };

  return {
    name: 'StandardCells_180nm',
    techName: DEFAULT_TECH.name,
    topCellName: 'TOP',
    cells: {
      INV: inv,
      NAND2: nand2,
      NOR2: nor2,
      TGATE: tgate,
      TOP: top,
    },
  };
}

/** Clean startup library with standard-cell templates available and an empty TOP cell. */
export function createBlankStartupLibrary(): Library {
  const base = createDefaultLibrary();
  const emptyTop: Cell = {
    name: 'TOP',
    shapes: [],
    instances: [],
    labels: [],
    ports: [],
    revision: 0,
  };
  return {
    ...base,
    name: 'Workspace_180nm',
    topCellName: 'TOP',
    cells: {
      ...base.cells,
      TOP: emptyTop,
    },
  };
}
