/**
 * Shape, instance, label, and port mutation commands.
 * Zero DOM or React dependencies.
 */

import { castDraft, produce } from 'immer';
import {
  wouldCreateCycle,
  type Cell,
  type Instance,
  type Label,
  type Library,
  type Port,
  type Shape,
} from './cell';
import type { Transform } from './geometry';
import type { Command } from './undoStack';

export function getCellOrThrow(library: Library, cellName: string): Cell {
  const cell = library.cells[cellName];
  if (!cell) {
    throw new Error(`Cell "${cellName}" not found in library "${library.name}"`);
  }
  return cell;
}

export class AddShapeCommand implements Command {
  public readonly label: string;

  constructor(
    private readonly cellName: string,
    private readonly shape: Shape,
  ) {
    this.label = `Add ${shape.layer} ${shape.kind}`;
  }

  execute(library: Library): Library {
    getCellOrThrow(library, this.cellName);
    return produce(library, (draft) => {
      const cell = draft.cells[this.cellName];
      if (!cell) return;
      cell.shapes.push(castDraft(this.shape));
      cell.revision += 1;
    });
  }

  undo(library: Library): Library {
    getCellOrThrow(library, this.cellName);
    return produce(library, (draft) => {
      const cell = draft.cells[this.cellName];
      if (!cell) return;
      const idx = cell.shapes.findIndex((s) => s.id === this.shape.id);
      if (idx !== -1) {
        cell.shapes.splice(idx, 1);
      }
      cell.revision += 1;
    });
  }
}

export class RemoveShapesCommand implements Command {
  public readonly label: string;
  private removed: Array<{ index: number; shape: Shape }> = [];

  constructor(
    private readonly cellName: string,
    private readonly shapeIds: readonly string[],
  ) {
    this.label = shapeIds.length === 1 ? 'Delete shape' : `Delete ${shapeIds.length} shapes`;
  }

  execute(library: Library): Library {
    const cell = getCellOrThrow(library, this.cellName);
    const idSet = new Set(this.shapeIds);
    this.removed = [];
    cell.shapes.forEach((shape, index) => {
      if (idSet.has(shape.id)) {
        this.removed.push({ index, shape });
      }
    });
    return produce(library, (draft) => {
      const target = draft.cells[this.cellName];
      if (!target) return;
      target.shapes = target.shapes.filter((s) => !idSet.has(s.id));
      target.revision += 1;
    });
  }

  undo(library: Library): Library {
    getCellOrThrow(library, this.cellName);
    return produce(library, (draft) => {
      const target = draft.cells[this.cellName];
      if (!target) return;
      const sorted = [...this.removed].sort((a, b) => a.index - b.index);
      for (const entry of sorted) {
        const insertAt = Math.min(entry.index, target.shapes.length);
        target.shapes.splice(insertAt, 0, castDraft(entry.shape));
      }
      target.revision += 1;
    });
  }
}

export class UpdateShapeCommand implements Command {
  public readonly label: string;
  private previousShape: Shape | null = null;

  constructor(
    private readonly cellName: string,
    private readonly shapeId: string,
    private readonly nextShape: Shape,
    label = 'Modify shape',
  ) {
    this.label = label;
  }

  execute(library: Library): Library {
    const cell = getCellOrThrow(library, this.cellName);
    const idx = cell.shapes.findIndex((s) => s.id === this.shapeId);
    if (idx === -1) {
      throw new Error(`Shape "${this.shapeId}" not found in cell "${this.cellName}"`);
    }
    this.previousShape = cell.shapes[idx] ?? null;
    return produce(library, (draft) => {
      const target = draft.cells[this.cellName];
      if (!target) return;
      target.shapes[idx] = castDraft(this.nextShape);
      target.revision += 1;
    });
  }

  undo(library: Library): Library {
    const prev = this.previousShape;
    if (!prev) {
      throw new Error('Cannot undo UpdateShapeCommand before execute()');
    }
    return produce(library, (draft) => {
      const target = draft.cells[this.cellName];
      if (!target) return;
      const idx = target.shapes.findIndex((s) => s.id === this.nextShape.id);
      if (idx !== -1) {
        target.shapes[idx] = castDraft(prev);
      }
      target.revision += 1;
    });
  }
}

export class AddInstanceCommand implements Command {
  public readonly label: string;

  constructor(
    private readonly cellName: string,
    private readonly instance: Instance,
  ) {
    this.label = `Place ${instance.cellName}`;
  }

  execute(library: Library): Library {
    getCellOrThrow(library, this.cellName);
    if (!library.cells[this.instance.cellName]) {
      throw new Error(
        `Cannot instantiate missing cell "${this.instance.cellName}" inside "${this.cellName}"`,
      );
    }
    if (wouldCreateCycle(library, this.cellName, this.instance.cellName)) {
      throw new Error(
        `Cyclic instantiation forbidden: placing "${this.instance.cellName}" in "${this.cellName}" creates a cycle`,
      );
    }
    return produce(library, (draft) => {
      const cell = draft.cells[this.cellName];
      if (!cell) return;
      cell.instances.push(this.instance);
      cell.revision += 1;
    });
  }

  undo(library: Library): Library {
    getCellOrThrow(library, this.cellName);
    return produce(library, (draft) => {
      const cell = draft.cells[this.cellName];
      if (!cell) return;
      const idx = cell.instances.findIndex((i) => i.id === this.instance.id);
      if (idx !== -1) {
        cell.instances.splice(idx, 1);
      }
      cell.revision += 1;
    });
  }
}

export class RemoveInstancesCommand implements Command {
  public readonly label: string;
  private removed: Array<{ index: number; instance: Instance }> = [];

  constructor(
    private readonly cellName: string,
    private readonly instanceIds: readonly string[],
  ) {
    this.label =
      instanceIds.length === 1 ? 'Delete instance' : `Delete ${instanceIds.length} instances`;
  }

  execute(library: Library): Library {
    const cell = getCellOrThrow(library, this.cellName);
    const idSet = new Set(this.instanceIds);
    this.removed = [];
    cell.instances.forEach((instance, index) => {
      if (idSet.has(instance.id)) {
        this.removed.push({ index, instance });
      }
    });
    return produce(library, (draft) => {
      const target = draft.cells[this.cellName];
      if (!target) return;
      target.instances = target.instances.filter((i) => !idSet.has(i.id));
      target.revision += 1;
    });
  }

  undo(library: Library): Library {
    getCellOrThrow(library, this.cellName);
    return produce(library, (draft) => {
      const target = draft.cells[this.cellName];
      if (!target) return;
      const sorted = [...this.removed].sort((a, b) => a.index - b.index);
      for (const entry of sorted) {
        const insertAt = Math.min(entry.index, target.instances.length);
        target.instances.splice(insertAt, 0, entry.instance);
      }
      target.revision += 1;
    });
  }
}

export class AddLabelCommand implements Command {
  public readonly label: string;

  constructor(
    private readonly cellName: string,
    private readonly item: Label,
  ) {
    this.label = `Add label "${item.text}"`;
  }

  execute(library: Library): Library {
    getCellOrThrow(library, this.cellName);
    return produce(library, (draft) => {
      const cell = draft.cells[this.cellName];
      if (!cell) return;
      cell.labels.push(this.item);
      cell.revision += 1;
    });
  }

  undo(library: Library): Library {
    getCellOrThrow(library, this.cellName);
    return produce(library, (draft) => {
      const cell = draft.cells[this.cellName];
      if (!cell) return;
      cell.labels = cell.labels.filter((l) => l.id !== this.item.id);
      cell.revision += 1;
    });
  }
}

export class AddPortCommand implements Command {
  public readonly label: string;

  constructor(
    private readonly cellName: string,
    private readonly port: Port,
  ) {
    this.label = `Add port "${port.name}"`;
  }

  execute(library: Library): Library {
    getCellOrThrow(library, this.cellName);
    return produce(library, (draft) => {
      const cell = draft.cells[this.cellName];
      if (!cell) return;
      cell.ports.push(this.port);
      cell.revision += 1;
    });
  }

  undo(library: Library): Library {
    getCellOrThrow(library, this.cellName);
    return produce(library, (draft) => {
      const cell = draft.cells[this.cellName];
      if (!cell) return;
      cell.ports = cell.ports.filter((p) => p.id !== this.port.id);
      cell.revision += 1;
    });
  }
}

export class UpdateInstanceTransformCommand implements Command {
  public readonly label: string;
  private previous: Transform | null = null;

  constructor(
    private readonly cellName: string,
    private readonly instanceId: string,
    private readonly nextTransform: Transform,
    label = 'Move instance',
  ) {
    this.label = label;
  }

  execute(library: Library): Library {
    const cell = getCellOrThrow(library, this.cellName);
    const existing = cell.instances.find((i) => i.id === this.instanceId);
    if (!existing) throw new Error(`Instance "${this.instanceId}" not found in "${this.cellName}"`);
    this.previous = existing.transform;
    return produce(library, (draft) => {
      const target = draft.cells[this.cellName];
      const inst = target?.instances.find((i) => i.id === this.instanceId);
      if (!target || !inst) return;
      inst.transform = this.nextTransform;
      target.revision += 1;
    });
  }

  undo(library: Library): Library {
    if (!this.previous) return library;
    const prev = this.previous;
    return produce(library, (draft) => {
      const target = draft.cells[this.cellName];
      const inst = target?.instances.find((i) => i.id === this.instanceId);
      if (!target || !inst) return;
      inst.transform = prev;
      target.revision += 1;
    });
  }
}
