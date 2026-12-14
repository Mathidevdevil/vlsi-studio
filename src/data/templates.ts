import { makeTransform, type Cell, type Library } from '../core';
import { buildInvCell, buildNand2Cell, buildNor2Cell, buildTgateCell } from '../core/stdcells';
import { compileSchematicSheet } from '../schematic/netlister';
import { createEmptySchematicProject, createDefaultSchematicProject } from '../schematic/defaults';
import type { SchematicProject } from '../schematic/types';
import {
  buildCurrentMirrorCell,
  buildDiffOta5tCell,
  buildInvX1Cell,
  buildMillerOpampCell,
  buildNand2X1Cell,
  buildSingleNmosCell,
  buildSram6tCell,
  createLamBuilder,
} from './templateBuilders';
import { pdkToTechFile, type PdkConfig } from './pdks';

export interface TemplateEntry {
  readonly id: string;
  readonly name: string;
  readonly category: 'Starter' | 'Digital' | 'Memory' | 'Analog' | 'Chip';
  readonly description: string;
}

export const TEMPLATE_CATALOG: readonly TemplateEntry[] = [
  { id: 'blank', name: 'Blank Canvas', category: 'Starter', description: 'Clean empty TOP cell' },
  {
    id: 'nmos_test',
    name: 'Single NMOS Test Cell',
    category: 'Starter',
    description: 'Single poly-over-ndiff NMOS transistor with G/S/D pins',
  },
  { id: 'inv_x1', name: 'CMOS Inverter (INV_X1)', category: 'Digital', description: 'Y = ~A' },
  {
    id: 'nand2_x1',
    name: '2-Input CMOS NAND (NAND2_X1)',
    category: 'Digital',
    description: 'Y = ~(A & B)',
  },
  { id: 'sram_6t', name: '6T CMOS SRAM Bitcell', category: 'Memory', description: 'WL/BL/BLB/Q' },
  {
    id: 'ringo_3',
    name: '3-Stage Ring Oscillator (Hier.)',
    category: 'Digital',
    description: '3x INV_X1 instances (supports edit-in-place)',
  },
  {
    id: 'curr_mirror',
    name: 'Matched 1:2 Analog Current Mirror',
    category: 'Analog',
    description: '1:2 unit-ratio matched NMOS mirror',
  },
  {
    id: 'diff_ota_5t',
    name: '5-Transistor Diff Pair OTA',
    category: 'Analog',
    description: 'Tail + diff pair + PMOS mirror load',
  },
  {
    id: 'miller_opamp',
    name: 'Two-Stage Miller CMOS Op-Amp',
    category: 'Analog',
    description: 'Differential stage + CS gain + compensation cap & R',
  },
  {
    id: 'risc_alu_4b',
    name: '4-Bit RISC CPU ALU Core',
    category: 'Chip',
    description: 'Hierarchical 4-slice ALU instances & M2 carry bus',
  },
  {
    id: 'mini_chip',
    name: 'Mini Full-Chip IC',
    category: 'Chip',
    description: 'Perimeter bond pads, ESD diodes, power rings & core',
  },
];

function buildRingOsc3Cell(lam: number): Cell {
  const b = createLamBuilder('RINGO_3', lam);
  const w = 24;
  b.rect('metal2', 0, 26, w * 3, 29, 'OSC_LOOP');
  b.via1(16, 27, 'N1');
  b.via1(w + 8, 27, 'N1');
  b.rect('metal1', 16, 25, w + 8, 29, 'N1');
  b.port('OUT', 'metal2', 0, 26, w * 3, 29, 'output');
  const cell = b.build();
  return {
    ...cell,
    instances: [
      { id: 'U0', cellName: 'INV_X1', transform: makeTransform(0, 0, 0, false) },
      { id: 'U1', cellName: 'INV_X1', transform: makeTransform(24 * lam, 0, 0, false) },
      { id: 'U2', cellName: 'INV_X1', transform: makeTransform(48 * lam, 0, 0, false) },
    ],
  };
}

function buildRiscAlu4bCell(lam: number): Cell {
  const b = createLamBuilder('RISC_ALU_4B', lam);
  b.rect('metal2', 0, 48, 128, 52, 'VDD');
  b.rect('metal2', 0, -6, 128, -2, 'VSS');
  b.port('VDD', 'metal2', 0, 48, 128, 52, 'power');
  b.port('VSS', 'metal2', 0, -6, 128, -2, 'power');
  const cell = b.build();
  return {
    ...cell,
    instances: [0, 1, 2, 3].flatMap((bit) => [
      {
        id: `SLICE${bit}_INV`,
        cellName: 'INV_X1',
        transform: makeTransform(bit * 32 * lam, 0, 0, false),
      },
      {
        id: `SLICE${bit}_NAND`,
        cellName: 'NAND2_X1',
        transform: makeTransform(bit * 32 * lam, 54 * lam, 0, false),
      },
    ]),
  };
}

function buildMiniChipCell(lam: number): Cell {
  const b = createLamBuilder('MINI_CHIP_IC', lam);
  // Outer VDD/VSS power rings
  b.rect('metal2', 0, 0, 180, 6, 'VSS');
  b.rect('metal2', 0, 140, 180, 146, 'VDD');
  b.rect('metal2', 0, 0, 6, 146, 'VSS');
  b.rect('metal2', 174, 0, 180, 146, 'VDD');
  b.port('VSS', 'metal2', 0, 0, 180, 6, 'power');
  b.port('VDD', 'metal2', 0, 140, 180, 146, 'power');
  // 4 perimeter bond pads + ESD protection diodes
  for (let i = 0; i < 4; i++) {
    const px = 22 + i * 38;
    b.rect('metal3', px, 152, px + 18, 170, `PAD_TOP_${i}`);
    b.rect('ndiff', px + 2, 130, px + 14, 136);
  }
  const cell = b.build();
  return {
    ...cell,
    instances: [
      {
        id: 'CORE_ALU',
        cellName: 'RISC_ALU_4B',
        transform: makeTransform(24 * lam, 22 * lam, 0, false),
      },
    ],
  };
}

export function buildTemplateWorkspace(
  templateId: string,
  pdk: PdkConfig,
): {
  readonly library: Library;
  readonly schematic: SchematicProject;
  readonly simulatorNetlist: string;
} {
  const lam = pdk.lambdaNm;
  const tech = pdkToTechFile(pdk);
  const invX1 = buildInvX1Cell(lam);
  const nand2X1 = buildNand2X1Cell(lam);
  const baseCells: Record<string, Cell> = {
    INV: buildInvCell(),
    NAND2: buildNand2Cell(),
    NOR2: buildNor2Cell(),
    TGATE: buildTgateCell(),
    INV_X1: invX1,
    NAND2_X1: nand2X1,
  };
  let topCell: Cell = {
    name: 'TOP',
    shapes: [],
    instances: [],
    labels: [],
    ports: [],
    revision: 0,
  };
  let schematic: SchematicProject = createEmptySchematicProject();

  switch (templateId) {
    case 'nmos_test':
      topCell = buildSingleNmosCell(lam);
      break;
    case 'inv_x1':
      topCell = invX1;
      schematic = createDefaultSchematicProject();
      break;
    case 'nand2_x1': {
      topCell = nand2X1;
      const sch = createDefaultSchematicProject();
      schematic = { ...sch, activeSheetName: 'NAND2' };
      break;
    }
    case 'sram_6t':
      topCell = buildSram6tCell(lam);
      break;
    case 'ringo_3':
      topCell = buildRingOsc3Cell(lam);
      break;
    case 'curr_mirror':
      topCell = buildCurrentMirrorCell(lam);
      break;
    case 'diff_ota_5t':
      topCell = buildDiffOta5tCell(lam);
      break;
    case 'miller_opamp':
      topCell = buildMillerOpampCell(lam);
      break;
    case 'risc_alu_4b':
      topCell = buildRiscAlu4bCell(lam);
      break;
    case 'mini_chip': {
      const alu = buildRiscAlu4bCell(lam);
      baseCells[alu.name] = alu;
      topCell = buildMiniChipCell(lam);
      break;
    }
    default:
      break;
  }

  const cells: Record<string, Cell> = {
    ...baseCells,
    [topCell.name]: topCell,
  };
  const library: Library = {
    name: `VLSI_Studio_${topCell.name}`,
    techName: tech.name,
    topCellName: topCell.name,
    cells,
  };

  const simText =
    templateId === 'inv_x1' || templateId === 'nand2_x1'
      ? compileSchematicSheet(schematic).fullSpiceSimText
      : '';

  return { library, schematic, simulatorNetlist: simText };
}
