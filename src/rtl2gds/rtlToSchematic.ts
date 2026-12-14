/**
 * Converts a synthesized RTL netlist into a hierarchical CMOS SchematicSheet
 * and compiled SPICE simulation testbench. Zero DOM or React dependencies.
 */

import { createDefaultSchematicProject } from '../schematic/defaults';
import { compileSchematicSheet, type SchematicNetlistResult } from '../schematic/netlister';
import { getInstanceWorldPins } from '../schematic/symbols';
import type {
  SchematicInstance,
  SchematicNetLabel,
  SchematicProject,
  SchematicSheet,
  WireSegment,
} from '../schematic/types';
import { STDCELL_CUSTOM_SYMBOLS, createDffSheet, createNor2Sheet } from './stdcellSchematics';
import type { SynthesizedNetlist } from './types';

export interface RtlSchematicSyncResult {
  readonly project: SchematicProject;
  readonly compiled: SchematicNetlistResult;
}

/** Builds a cleanly laid-out SchematicSheet from `netlist` and compiles it to transistor SPICE. */
export function buildSchematicFromRtl(
  netlist: SynthesizedNetlist,
  baseProject: SchematicProject,
): RtlSchematicSyncResult {
  const customSymbols = {
    ...baseProject.customSymbols,
    ...STDCELL_CUSTOM_SYMBOLS,
  };

  const instances: SchematicInstance[] = [];
  const wires: WireSegment[] = [];
  const labels: SchematicNetLabel[] = [];
  let seq = 0;

  // Power rails
  instances.push(
    {
      id: `rtl_vdd`,
      refDes: 'VDD',
      kind: 'vdd',
      x: 60,
      y: 40,
      rotation: 0,
      mirrorX: false,
      properties: {},
    },
    {
      id: `rtl_gnd`,
      refDes: 'GND',
      kind: 'gnd',
      x: 120,
      y: 60,
      rotation: 0,
      mirrorX: false,
      properties: {},
    },
  );

  // Input ports along left edge
  const inputs = netlist.ports.filter((p) => p.direction === 'input');
  const outputs = netlist.ports.filter((p) => p.direction === 'output');

  inputs.forEach((p, idx) => {
    const y = 120 + idx * 60;
    instances.push({
      id: `rtl_pi_${++seq}`,
      refDes: `P_${p.name}`,
      kind: 'port',
      x: 60,
      y,
      rotation: 0,
      mirrorX: false,
      properties: { name: p.name, direction: 'input' },
    });
    wires.push({ id: `rw_${++seq}`, x1: 100, y1: y, x2: 120, y2: y });
    labels.push({ id: `rl_${++seq}`, x: 120, y, name: p.name });
  });

  // Synthesized standard-cell gate symbols in clean grid columns
  const cols = Math.max(1, Math.ceil(Math.sqrt(netlist.gates.length)));
  let maxGateX = 280;
  netlist.gates.forEach((gate, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const gx = 260 + col * 200;
    const gy = 140 + row * 120;
    maxGateX = Math.max(maxGateX, gx);

    const inst: SchematicInstance = {
      id: `rtl_g_${++seq}`,
      refDes: `U${idx + 1}`,
      kind: 'subckt',
      subcktName: gate.type,
      x: gx,
      y: gy,
      rotation: 0,
      mirrorX: false,
      properties: { cell: gate.type },
    };
    instances.push(inst);

    const worldPins = getInstanceWorldPins(inst, customSymbols);
    for (const pin of worldPins) {
      const net = gate.pins[pin.name] ?? 'VSS';
      const stubX = pin.x < gx ? pin.x - 20 : pin.x + 20;
      wires.push({ id: `rw_${++seq}`, x1: pin.x, y1: pin.y, x2: stubX, y2: pin.y });
      labels.push({ id: `rl_${++seq}`, x: stubX, y: pin.y, name: net });
    }
  });

  // Output ports along right edge
  const outX = maxGateX + 220;
  outputs.forEach((p, idx) => {
    const y = 120 + idx * 60;
    instances.push({
      id: `rtl_po_${++seq}`,
      refDes: `P_${p.name}`,
      kind: 'port',
      x: outX,
      y,
      rotation: 180,
      mirrorX: false,
      properties: { name: p.name, direction: 'output' },
    });
    wires.push({ id: `rw_${++seq}`, x1: outX - 40, y1: y, x2: outX - 60, y2: y });
    labels.push({ id: `rl_${++seq}`, x: outX - 60, y, name: p.name });
  });

  const generatedSheet: SchematicSheet = {
    name: netlist.topModule,
    instances,
    wires,
    labels,
  };

  const defaultSheets = createDefaultSchematicProject().sheets;
  const invSheet = baseProject.sheets.INV ?? defaultSheets.INV;
  const nandSheet = baseProject.sheets.NAND2 ?? defaultSheets.NAND2;
  const sheets: Record<string, SchematicSheet> = {
    ...baseProject.sheets,
    NOR2: baseProject.sheets.NOR2 ?? createNor2Sheet(),
    DFF: baseProject.sheets.DFF ?? createDffSheet(),
    [netlist.topModule]: generatedSheet,
  };
  if (invSheet) sheets.INV = invSheet;
  if (nandSheet) sheets.NAND2 = nandSheet;

  const nextProject: SchematicProject = {
    activeSheetName: netlist.topModule,
    customSymbols,
    sheets,
  };

  const compiled = compileSchematicSheet(nextProject, netlist.topModule);
  return { project: nextProject, compiled };
}
