/**
 * Hierarchical cell flattening with transitive-revision memoization and spatial indexing.
 * Zero DOM or React dependencies.
 */

import {
  expandInstanceTransforms,
  shapeBoundingBox,
  transformShape,
  type Label,
  type Library,
  type Port,
  type Shape,
} from './cell';
import {
  IDENTITY_TRANSFORM,
  applyTransformToPoint,
  applyTransformToRect,
  boundingBoxOfRects,
  composeTransforms,
  type Rect,
  type Transform,
} from './geometry';
import { SpatialIndex } from './spatialIndex';

export interface FlattenedShape {
  readonly shape: Shape;
  readonly hierarchyPath: readonly string[];
}

export interface FlattenedLabel {
  readonly label: Label;
  readonly hierarchyPath: readonly string[];
}

export interface FlattenedPort {
  readonly port: Port;
  readonly hierarchyPath: readonly string[];
}

export interface FlattenedCell {
  readonly cellName: string;
  readonly shapes: readonly FlattenedShape[];
  readonly labels: readonly FlattenedLabel[];
  readonly ports: readonly FlattenedPort[];
  readonly bbox: Rect | null;
}

export class FlattenCache {
  private readonly entries = new Map<string, { signature: string; data: FlattenedCell }>();

  get(key: string, signature: string): FlattenedCell | undefined {
    const hit = this.entries.get(key);
    if (hit && hit.signature === signature) {
      return hit.data;
    }
    return undefined;
  }

  set(key: string, signature: string, data: FlattenedCell): void {
    this.entries.set(key, { signature, data });
  }

  clear(): void {
    this.entries.clear();
  }

  get size(): number {
    return this.entries.size;
  }
}

function computeHierarchySignature(
  library: Library,
  cellName: string,
  active: Set<string>,
): string {
  if (active.has(cellName)) {
    throw new Error(`Cyclic instantiation detected at cell "${cellName}"`);
  }
  const cell = library.cells[cellName];
  if (!cell) {
    throw new Error(`Cell "${cellName}" does not exist in library "${library.name}"`);
  }
  active.add(cellName);
  const childSigs = cell.instances.map((inst) => {
    const sub = computeHierarchySignature(library, inst.cellName, active);
    return `${inst.id}:${sub}`;
  });
  active.delete(cellName);
  return `${cellName}@${cell.revision}[${childSigs.join(',')}]`;
}

/**
 * Recursively flattens a cell's hierarchy into top-level coordinates.
 * Uses `cache` keyed by transitive cell revisions when provided.
 */
export function flattenCell(
  library: Library,
  cellName: string,
  cache?: FlattenCache,
  maxDepth = 64,
): FlattenedCell {
  const signature = cache ? computeHierarchySignature(library, cellName, new Set()) : '';
  if (cache) {
    const cached = cache.get(cellName, signature);
    if (cached) return cached;
  }

  const shapes: FlattenedShape[] = [];
  const labels: FlattenedLabel[] = [];
  const ports: FlattenedPort[] = [];
  const rectsForBbox: Rect[] = [];

  function visit(
    currentName: string,
    accumTransform: Transform,
    hierarchyPath: readonly string[],
    depth: number,
    activePath: Set<string>,
  ): void {
    if (depth > maxDepth) {
      throw new Error(`Hierarchy depth exceeded maxDepth (${maxDepth}) at "${currentName}"`);
    }
    if (activePath.has(currentName)) {
      throw new Error(`Cyclic instantiation detected at cell "${currentName}"`);
    }
    const cell = library.cells[currentName];
    if (!cell) {
      throw new Error(`Referenced cell "${currentName}" not found in library "${library.name}"`);
    }

    activePath.add(currentName);

    for (const shape of cell.shapes) {
      const transformed = transformShape(shape, accumTransform);
      shapes.push({ shape: transformed, hierarchyPath });
      rectsForBbox.push(shapeBoundingBox(transformed));
    }

    for (const label of cell.labels) {
      const transformedLabel: Label = {
        ...label,
        position: applyTransformToPoint(accumTransform, label.position),
      };
      labels.push({ label: transformedLabel, hierarchyPath });
    }

    for (const port of cell.ports) {
      const transformedRect = applyTransformToRect(accumTransform, port.rect);
      const transformedPort: Port = {
        ...port,
        rect: transformedRect,
      };
      ports.push({ port: transformedPort, hierarchyPath });
      rectsForBbox.push(transformedRect);
    }

    for (const inst of cell.instances) {
      const expansions = expandInstanceTransforms(inst);
      for (const exp of expansions) {
        const nextTransform = composeTransforms(accumTransform, exp.transform);
        const instLabel = `${inst.id}${exp.suffix}`;
        visit(inst.cellName, nextTransform, [...hierarchyPath, instLabel], depth + 1, activePath);
      }
    }

    activePath.delete(currentName);
  }

  visit(cellName, IDENTITY_TRANSFORM, [], 0, new Set());

  const result: FlattenedCell = {
    cellName,
    shapes,
    labels,
    ports,
    bbox: boundingBoxOfRects(rectsForBbox),
  };

  if (cache) {
    cache.set(cellName, signature, result);
  }
  return result;
}

export function getCellBoundingBox(
  library: Library,
  cellName: string,
  cache?: FlattenCache,
): Rect | null {
  return flattenCell(library, cellName, cache).bbox;
}

export function buildFlattenedShapeIndex(flattened: FlattenedCell): SpatialIndex<FlattenedShape> {
  const index = new SpatialIndex<FlattenedShape>();
  index.load(
    flattened.shapes.map((fs) => ({
      rect: shapeBoundingBox(fs.shape),
      item: fs,
    })),
  );
  return index;
}
