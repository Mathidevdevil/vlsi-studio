/**
 * Pure Extraction + LVS telemetry helper combining layout extractor & LVS engine.
 */

import type { Library, TechFile } from '../core';
import { extractCellNetlist, type ExtractedNetlist } from '../extract';
import { runLvsComparison, type LvsReport } from '../lvs';
import { compileSchematicSheet } from '../schematic/netlister';
import type { SchematicProject } from '../schematic/types';

export { extractCellNetlist } from '../extract';
export type { ExtractedNetlist, MosfetDevice } from '../extract/types';

export interface WorkspaceTelemetry {
  readonly mosCount: number;
  readonly netCount: number;
  readonly lvsStatus: 'clean' | 'mismatch' | 'empty';
  readonly extracted: ExtractedNetlist;
  readonly lvsResult: LvsReport | null;
}

export function computeWorkspaceTelemetry(
  library: Library,
  cellName: string,
  tech: TechFile,
  schematic: SchematicProject,
): WorkspaceTelemetry {
  const extracted = extractCellNetlist(library, cellName, tech, true);
  const compiledSch = compileSchematicSheet(schematic);
  if (extracted.devices.length === 0 || compiledSch.netlist.devices.length === 0) {
    return {
      mosCount: extracted.devices.length,
      netCount: extracted.nets.length,
      lvsStatus: 'empty',
      extracted,
      lvsResult: null,
    };
  }
  const lvsResult = runLvsComparison(extracted, compiledSch.netlist);
  return {
    mosCount: extracted.devices.length,
    netCount: extracted.nets.length,
    lvsStatus: lvsResult.status === 'MATCH' ? 'clean' : 'mismatch',
    extracted,
    lvsResult,
  };
}
