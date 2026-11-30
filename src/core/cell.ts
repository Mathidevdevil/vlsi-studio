/**
 * Hierarchical cell model, Library, and cycle detection.
 * Zero DOM or React dependencies.
 */

import {
  applyTransformToPolygon,
  applyTransformToRect,
  assertInt,
  composeTransforms,
  makeTransform,
  polygonBoundingBox,
  type ManhattanPolygon,
  type Point,
  type Rect,
  type Transform,
} from './geometry';
import type { LayerId } from './layers';

export interface RectShape {
  readonly id: string;
  readonly kind: 'rect';
  readonly layer: LayerId;
  readonly rect: Rect;
  readonly netName?: string;
}

export interface PolygonShape {
  readonly id: string;
  readonly kind: 'polygon';
  readonly layer: LayerId;
  readonly polygon: ManhattanPolygon;
  readonly netName?: string;
}

export type Shape = RectShape | PolygonShape;

export interface InstanceArray {
  readonly rows: number;
  readonly cols: number;
  readonly rowPitchDbu: number;
  readonly colPitchDbu: number;
}

export interface Instance {
  readonly id: string;
  readonly cellName: string;
  readonly transform: Transform;
  readonly array?: InstanceArray;
}

export interface Label {
  readonly id: string;
  readonly layer: LayerId;
  readonly position: Point;
  readonly text: string;
}

export type PortDirection = 'input' | 'output' | 'inout' | 'power';

export interface Port {
  readonly id: string;
  readonly name: string;
  readonly layer: LayerId;
  readonly rect: Rect;
  readonly direction: PortDirection;
}

export interface Cell {
  readonly name: string;
  readonly shapes: readonly Shape[];
  readonly instances: readonly Instance[];
  readonly labels: readonly Label[];
  readonly ports: readonly Port[];
  readonly revision: number;
}

export interface Library {
  readonly name: string;
  readonly techName: string;
  readonly topCellName: string;
  readonly cells: Readonly<Record<string, Cell>>;
}

export function createEmptyCell(name: string): Cell {
  return {
    name,
    shapes: [],
    instances: [],
    labels: [],
    ports: [],
    revision: 0,
  };
}

export function shapeBoundingBox(shape: Shape): Rect {
  return shape.kind === 'rect' ? shape.rect : polygonBoundingBox(shape.polygon);
}

export function transformShape(shape: Shape, transform: Transform): Shape {
  if (shape.kind === 'rect') {
    return {
      ...shape,
      rect: applyTransformToRect(transform, shape.rect),
    };
  }
  return {
    ...shape,
    polygon: applyTransformToPolygon(transform, shape.polygon),
  };
}

/**
 * Checks whether adding an instance of `childCellName` inside `parentCellName`
 * would introduce a cyclic dependency in `library`.
 */
export function wouldCreateCycle(
  library: Library,
  parentCellName: string,
  childCellName: string,
): boolean {
  if (parentCellName === childCellName) {
    return true;
  }
  const visited = new Set<string>();
  const stack: string[] = [childCellName];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current || visited.has(current)) continue;
    if (current === parentCellName) {
      return true;
    }
    visited.add(current);
    const cell = library.cells[current];
    if (!cell) continue;
    for (const inst of cell.instances) {
      if (!visited.has(inst.cellName)) {
        stack.push(inst.cellName);
      }
    }
  }
  return false;
}

/**
 * Detects any cycle in the cell instantiation graph.
 * Returns the cycle path if found, or null if acyclic.
 */
export function detectLibraryCycles(library: Library): readonly string[] | null {
  const state = new Map<string, 'visiting' | 'visited'>();
  const path: string[] = [];

  function dfs(cellName: string): readonly string[] | null {
    state.set(cellName, 'visiting');
    path.push(cellName);
    const cell = library.cells[cellName];
    if (cell) {
      for (const inst of cell.instances) {
        const target = inst.cellName;
        const targetState = state.get(target);
        if (targetState === 'visiting') {
          const idx = path.indexOf(target);
          return [...path.slice(idx), target];
        }
        if (!targetState) {
          const found = dfs(target);
          if (found) return found;
        }
      }
    }
    path.pop();
    state.set(cellName, 'visited');
    return null;
  }

  for (const cellName of Object.keys(library.cells)) {
    if (!state.has(cellName)) {
      const cycle = dfs(cellName);
      if (cycle) return cycle;
    }
  }
  return null;
}

/**
 * Expands an instance (and optional 2D array) into concrete transforms relative to parent.
 * Array offsets are applied in local coordinates before `instance.transform`.
 */
export function expandInstanceTransforms(
  instance: Instance,
): ReadonlyArray<{ suffix: string; transform: Transform }> {
  if (!instance.array) {
    return [{ suffix: '', transform: instance.transform }];
  }
  const { rows, cols, rowPitchDbu, colPitchDbu } = instance.array;
  const rCount = assertInt(rows, 'array.rows');
  const cCount = assertInt(cols, 'array.cols');
  const rPitch = assertInt(rowPitchDbu, 'array.rowPitchDbu');
  const cPitch = assertInt(colPitchDbu, 'array.colPitchDbu');
  if (rCount < 1 || cCount < 1) {
    throw new Error(`Instance array rows/cols must be >= 1, got ${rCount}x${cCount}`);
  }
  const results: Array<{ suffix: string; transform: Transform }> = [];
  for (let r = 0; r < rCount; r++) {
    for (let c = 0; c < cCount; c++) {
      const offset = makeTransform(c * cPitch, r * rPitch, 0, false);
      results.push({
        suffix: `[${r},${c}]`,
        transform: composeTransforms(instance.transform, offset),
      });
    }
  }
  return results;
}
