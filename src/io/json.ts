/**
 * Schema-versioned JSON serialization and validation for VLSI Studio Libraries.
 * Zero DOM or React dependencies.
 */

import {
  detectLibraryCycles,
  type Cell,
  type Instance,
  type Label,
  type Library,
  type Port,
  type PortDirection,
  type Shape,
} from '../core/cell';
import {
  isManhattanPolygon,
  type Point,
  type Rect,
  type Rotation,
  type Transform,
} from '../core/geometry';
import { isLayerId } from '../core/layers';

export const PROJECT_SCHEMA_VERSION = 1;

export interface SerializedProject {
  readonly schemaVersion: number;
  readonly library: Library;
}

export class ProjectValidationError extends Error {
  constructor(
    public readonly path: string,
    message: string,
  ) {
    super(`Invalid project at ${path}: ${message}`);
    this.name = 'ProjectValidationError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function expectString(value: unknown, path: string, nonEmpty = false): string {
  if (typeof value !== 'string') {
    throw new ProjectValidationError(path, 'expected string');
  }
  if (nonEmpty && value.trim().length === 0) {
    throw new ProjectValidationError(path, 'expected non-empty string');
  }
  return value;
}

function expectInt(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || !Number.isFinite(value)) {
    throw new ProjectValidationError(path, `expected integer, got ${String(value)}`);
  }
  return value;
}

function expectBoolean(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') {
    throw new ProjectValidationError(path, 'expected boolean');
  }
  return value;
}

function parsePoint(value: unknown, path: string): Point {
  if (!isRecord(value)) {
    throw new ProjectValidationError(path, 'expected point object');
  }
  return {
    x: expectInt(value.x, `${path}.x`),
    y: expectInt(value.y, `${path}.y`),
  };
}

function parseRect(value: unknown, path: string): Rect {
  if (!isRecord(value)) {
    throw new ProjectValidationError(path, 'expected rect object');
  }
  const x1 = expectInt(value.x1, `${path}.x1`);
  const y1 = expectInt(value.y1, `${path}.y1`);
  const x2 = expectInt(value.x2, `${path}.x2`);
  const y2 = expectInt(value.y2, `${path}.y2`);
  if (x1 > x2 || y1 > y2) {
    throw new ProjectValidationError(path, 'rect must satisfy x1 <= x2 and y1 <= y2');
  }
  return { x1, y1, x2, y2 };
}

function parseRotation(value: unknown, path: string): Rotation {
  if (value === 0 || value === 90 || value === 180 || value === 270) {
    return value;
  }
  throw new ProjectValidationError(path, 'rotation must be 0, 90, 180, or 270');
}

function parseTransform(value: unknown, path: string): Transform {
  if (!isRecord(value)) {
    throw new ProjectValidationError(path, 'expected transform object');
  }
  return {
    dx: expectInt(value.dx, `${path}.dx`),
    dy: expectInt(value.dy, `${path}.dy`),
    rotation: parseRotation(value.rotation, `${path}.rotation`),
    mirrorX: expectBoolean(value.mirrorX, `${path}.mirrorX`),
  };
}

function parseShape(value: unknown, path: string): Shape {
  if (!isRecord(value)) {
    throw new ProjectValidationError(path, 'expected shape object');
  }
  const id = expectString(value.id, `${path}.id`, true);
  const kind = expectString(value.kind, `${path}.kind`, true);
  const layerRaw = expectString(value.layer, `${path}.layer`, true);
  if (!isLayerId(layerRaw)) {
    throw new ProjectValidationError(`${path}.layer`, `unknown layer "${layerRaw}"`);
  }
  const netName =
    value.netName === undefined ? undefined : expectString(value.netName, `${path}.netName`);

  if (kind === 'rect') {
    const rect = parseRect(value.rect, `${path}.rect`);
    return netName !== undefined
      ? { id, kind: 'rect', layer: layerRaw, rect, netName }
      : { id, kind: 'rect', layer: layerRaw, rect };
  }
  if (kind === 'polygon') {
    if (!isRecord(value.polygon) || !Array.isArray(value.polygon.points)) {
      throw new ProjectValidationError(`${path}.polygon`, 'expected polygon with points array');
    }
    const points = value.polygon.points.map((p, idx) =>
      parsePoint(p, `${path}.polygon.points[${idx}]`),
    );
    if (!isManhattanPolygon(points)) {
      throw new ProjectValidationError(
        `${path}.polygon`,
        'polygon must be valid closed Manhattan polygon',
      );
    }
    const polygon = { points };
    return netName !== undefined
      ? { id, kind: 'polygon', layer: layerRaw, polygon, netName }
      : { id, kind: 'polygon', layer: layerRaw, polygon };
  }
  throw new ProjectValidationError(`${path}.kind`, `unknown shape kind "${kind}"`);
}

function parseInstance(value: unknown, path: string): Instance {
  if (!isRecord(value)) {
    throw new ProjectValidationError(path, 'expected instance object');
  }
  const id = expectString(value.id, `${path}.id`, true);
  const cellName = expectString(value.cellName, `${path}.cellName`, true);
  const transform = parseTransform(value.transform, `${path}.transform`);
  if (value.array !== undefined) {
    if (!isRecord(value.array)) {
      throw new ProjectValidationError(`${path}.array`, 'expected array object');
    }
    const rows = expectInt(value.array.rows, `${path}.array.rows`);
    const cols = expectInt(value.array.cols, `${path}.array.cols`);
    if (rows < 1 || cols < 1) {
      throw new ProjectValidationError(`${path}.array`, 'rows and cols must be >= 1');
    }
    return {
      id,
      cellName,
      transform,
      array: {
        rows,
        cols,
        rowPitchDbu: expectInt(value.array.rowPitchDbu, `${path}.array.rowPitchDbu`),
        colPitchDbu: expectInt(value.array.colPitchDbu, `${path}.array.colPitchDbu`),
      },
    };
  }
  return { id, cellName, transform };
}

function parseLabel(value: unknown, path: string): Label {
  if (!isRecord(value)) {
    throw new ProjectValidationError(path, 'expected label object');
  }
  const layerRaw = expectString(value.layer, `${path}.layer`, true);
  if (!isLayerId(layerRaw)) {
    throw new ProjectValidationError(`${path}.layer`, `unknown layer "${layerRaw}"`);
  }
  return {
    id: expectString(value.id, `${path}.id`, true),
    layer: layerRaw,
    position: parsePoint(value.position, `${path}.position`),
    text: expectString(value.text, `${path}.text`, true),
  };
}

function parsePortDirection(value: unknown, path: string): PortDirection {
  if (value === 'input' || value === 'output' || value === 'inout' || value === 'power') {
    return value;
  }
  throw new ProjectValidationError(path, 'direction must be input, output, inout, or power');
}

function parsePort(value: unknown, path: string): Port {
  if (!isRecord(value)) {
    throw new ProjectValidationError(path, 'expected port object');
  }
  const layerRaw = expectString(value.layer, `${path}.layer`, true);
  if (!isLayerId(layerRaw)) {
    throw new ProjectValidationError(`${path}.layer`, `unknown layer "${layerRaw}"`);
  }
  return {
    id: expectString(value.id, `${path}.id`, true),
    name: expectString(value.name, `${path}.name`, true),
    layer: layerRaw,
    rect: parseRect(value.rect, `${path}.rect`),
    direction: parsePortDirection(value.direction, `${path}.direction`),
  };
}

function parseCell(value: unknown, expectedKey: string, path: string): Cell {
  if (!isRecord(value)) {
    throw new ProjectValidationError(path, 'expected cell object');
  }
  const name = expectString(value.name, `${path}.name`, true);
  if (name !== expectedKey) {
    throw new ProjectValidationError(`${path}.name`, `cell key "${expectedKey}" != name "${name}"`);
  }
  if (!Array.isArray(value.shapes)) {
    throw new ProjectValidationError(`${path}.shapes`, 'expected array');
  }
  if (!Array.isArray(value.instances)) {
    throw new ProjectValidationError(`${path}.instances`, 'expected array');
  }
  if (!Array.isArray(value.labels)) {
    throw new ProjectValidationError(`${path}.labels`, 'expected array');
  }
  if (!Array.isArray(value.ports)) {
    throw new ProjectValidationError(`${path}.ports`, 'expected array');
  }
  return {
    name,
    shapes: value.shapes.map((s, i) => parseShape(s, `${path}.shapes[${i}]`)),
    instances: value.instances.map((inst, i) => parseInstance(inst, `${path}.instances[${i}]`)),
    labels: value.labels.map((lbl, i) => parseLabel(lbl, `${path}.labels[${i}]`)),
    ports: value.ports.map((p, i) => parsePort(p, `${path}.ports[${i}]`)),
    revision: value.revision === undefined ? 0 : expectInt(value.revision, `${path}.revision`),
  };
}

export function serializeLibrary(library: Library): string {
  const payload: SerializedProject = {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    library,
  };
  return JSON.stringify(payload, null, 2);
}

export function deserializeLibrary(jsonText: string): Library {
  let raw: unknown;
  try {
    raw = JSON.parse(jsonText);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new ProjectValidationError('$', `malformed JSON (${msg})`);
  }

  if (!isRecord(raw)) {
    throw new ProjectValidationError('$', 'expected root JSON object');
  }

  const schemaVersion = expectInt(raw.schemaVersion, '$.schemaVersion');
  if (schemaVersion !== PROJECT_SCHEMA_VERSION) {
    throw new ProjectValidationError(
      '$.schemaVersion',
      `unsupported schemaVersion ${schemaVersion}; expected ${PROJECT_SCHEMA_VERSION}`,
    );
  }

  const libRaw = raw.library;
  if (!isRecord(libRaw)) {
    throw new ProjectValidationError('$.library', 'expected library object');
  }

  const name = expectString(libRaw.name, '$.library.name', true);
  const techName = expectString(libRaw.techName, '$.library.techName', true);
  const topCellName = expectString(libRaw.topCellName, '$.library.topCellName', true);
  if (!isRecord(libRaw.cells)) {
    throw new ProjectValidationError('$.library.cells', 'expected cells map');
  }

  const cells: Record<string, Cell> = {};
  for (const [key, cellVal] of Object.entries(libRaw.cells)) {
    cells[key] = parseCell(cellVal, key, `$.library.cells.${key}`);
  }

  if (!cells[topCellName]) {
    throw new ProjectValidationError(
      '$.library.topCellName',
      `topCellName "${topCellName}" does not exist in cells`,
    );
  }

  for (const cell of Object.values(cells)) {
    for (const inst of cell.instances) {
      if (!cells[inst.cellName]) {
        throw new ProjectValidationError(
          `$.library.cells.${cell.name}.instances`,
          `instance "${inst.id}" references missing cell "${inst.cellName}"`,
        );
      }
    }
  }

  const library: Library = { name, techName, topCellName, cells };
  const cycle = detectLibraryCycles(library);
  if (cycle) {
    throw new ProjectValidationError(
      '$.library.cells',
      `cyclic cell instantiation detected: ${cycle.join(' -> ')}`,
    );
  }

  return library;
}
