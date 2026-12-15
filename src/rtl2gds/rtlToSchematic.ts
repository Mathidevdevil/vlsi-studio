/**
 * Converts a synthesized RTL netlist into a hierarchical CMOS SchematicSheet
 * and compiled SPICE simulation testbench. Zero DOM or React dependencies.
 */

import { createDefaultSchematicProject } from '../schematic/defaults';
import { compileSchematicSheet, type SchematicNetlistResult } from '../schematic/netlister';
import type { SchematicProject, SchematicSheet } from '../schematic/types';
import { routeSynthesizedSchematic } from './rtlSchematicRouter';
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

  const generatedSheet = routeSynthesizedSchematic(netlist, customSymbols);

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
