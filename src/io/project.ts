/**
 * Unified VLSI Studio Project serializer (.vlsiproj.json).
 * Combines Layout Library, Schematic Project, and SPICE Simulator Netlist/Setup.
 * Zero DOM or React dependencies.
 */

import type { Library } from '../core';
import type { SchematicProject } from '../schematic/types';
import { PROJECT_SCHEMA_VERSION, ProjectValidationError, deserializeLibrary } from './json';

export const UNIFIED_PROJECT_SCHEMA_VERSION = 2;

export interface UnifiedProject {
  readonly schemaVersion: 2;
  readonly library: Library;
  readonly schematic: SchematicProject;
  readonly simulatorNetlist: string;
}

export function serializeUnifiedProject(project: Omit<UnifiedProject, 'schemaVersion'>): string {
  const payload: UnifiedProject = {
    schemaVersion: UNIFIED_PROJECT_SCHEMA_VERSION,
    library: project.library,
    schematic: project.schematic,
    simulatorNetlist: project.simulatorNetlist,
  };
  return JSON.stringify(payload, null, 2);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function deserializeUnifiedProject(
  jsonText: string,
  fallbackSchematic: SchematicProject,
  fallbackNetlist = '',
): UnifiedProject {
  let raw: unknown;
  try {
    raw = JSON.parse(jsonText);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new ProjectValidationError('$', `malformed JSON: ${msg}`);
  }

  if (!isRecord(raw)) {
    throw new ProjectValidationError('$', 'expected root JSON object');
  }

  // Allow backward-compatible import of v1 library-only files
  if (raw.schemaVersion === PROJECT_SCHEMA_VERSION) {
    const library = deserializeLibrary(jsonText);
    return {
      schemaVersion: UNIFIED_PROJECT_SCHEMA_VERSION,
      library,
      schematic: fallbackSchematic,
      simulatorNetlist: fallbackNetlist,
    };
  }

  if (raw.schemaVersion !== UNIFIED_PROJECT_SCHEMA_VERSION) {
    throw new ProjectValidationError(
      '$.schemaVersion',
      `unsupported schemaVersion ${String(raw.schemaVersion)}`,
    );
  }

  const library = deserializeLibrary(
    JSON.stringify({ schemaVersion: PROJECT_SCHEMA_VERSION, library: raw.library }),
  );

  if (!isRecord(raw.schematic)) {
    throw new ProjectValidationError('$.schematic', 'expected schematic project object');
  }
  if (
    typeof raw.schematic.activeSheetName !== 'string' ||
    !isRecord(raw.schematic.sheets) ||
    !raw.schematic.sheets[raw.schematic.activeSheetName]
  ) {
    throw new ProjectValidationError(
      '$.schematic.activeSheetName',
      'activeSheetName must exist in sheets map',
    );
  }

  const simulatorNetlist =
    typeof raw.simulatorNetlist === 'string' ? raw.simulatorNetlist : fallbackNetlist;

  return {
    schemaVersion: UNIFIED_PROJECT_SCHEMA_VERSION,
    library,
    schematic: raw.schematic as unknown as SchematicProject,
    simulatorNetlist,
  };
}
