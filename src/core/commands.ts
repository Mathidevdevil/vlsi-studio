/**
 * Library & Cell-level mutation commands, plus re-exports for shape commands & UndoStack.
 * Zero DOM or React dependencies.
 */

import { castDraft, produce } from 'immer';
import type { Cell, Library } from './cell';
import { getCellOrThrow } from './shapeCommands';
import type { Command } from './undoStack';

export { CompositeCommand, UndoStack, type Command } from './undoStack';
export {
  AddInstanceCommand,
  AddLabelCommand,
  AddPortCommand,
  AddShapeCommand,
  RemoveInstancesCommand,
  RemoveShapesCommand,
  UpdateShapeCommand,
} from './shapeCommands';

export class CreateCellCommand implements Command {
  public readonly label: string;

  constructor(private readonly cell: Cell) {
    this.label = `Create cell "${cell.name}"`;
  }

  execute(library: Library): Library {
    if (library.cells[this.cell.name]) {
      throw new Error(`Cell "${this.cell.name}" already exists`);
    }
    return produce(library, (draft) => {
      draft.cells[this.cell.name] = castDraft(this.cell);
    });
  }

  undo(library: Library): Library {
    return produce(library, (draft) => {
      Reflect.deleteProperty(draft.cells, this.cell.name);
    });
  }
}

export class DeleteCellCommand implements Command {
  public readonly label: string;
  private deletedCell: Cell | null = null;

  constructor(private readonly cellName: string) {
    this.label = `Delete cell "${cellName}"`;
  }

  execute(library: Library): Library {
    if (library.topCellName === this.cellName) {
      throw new Error(`Cannot delete top cell "${this.cellName}"`);
    }
    const cell = getCellOrThrow(library, this.cellName);
    for (const other of Object.values(library.cells)) {
      if (other.instances.some((inst) => inst.cellName === this.cellName)) {
        throw new Error(
          `Cannot delete cell "${this.cellName}": still instantiated in "${other.name}"`,
        );
      }
    }
    this.deletedCell = cell;
    return produce(library, (draft) => {
      Reflect.deleteProperty(draft.cells, this.cellName);
    });
  }

  undo(library: Library): Library {
    const prev = this.deletedCell;
    if (!prev) {
      throw new Error('Cannot undo DeleteCellCommand before execute()');
    }
    return produce(library, (draft) => {
      draft.cells[this.cellName] = castDraft(prev);
    });
  }
}

export class RenameCellCommand implements Command {
  public readonly label: string;

  constructor(
    private readonly oldName: string,
    private readonly newName: string,
  ) {
    this.label = `Rename cell "${oldName}" to "${newName}"`;
  }

  private swapName(library: Library, from: string, to: string): Library {
    getCellOrThrow(library, from);
    if (!to.trim()) {
      throw new Error('Cell name cannot be empty');
    }
    if (library.cells[to]) {
      throw new Error(`Target cell name "${to}" already exists`);
    }
    return produce(library, (draft) => {
      const existing = draft.cells[from];
      if (!existing) return;
      Reflect.deleteProperty(draft.cells, from);
      existing.name = to;
      existing.revision += 1;
      draft.cells[to] = existing;
      if (draft.topCellName === from) {
        draft.topCellName = to;
      }
      for (const cell of Object.values(draft.cells)) {
        let modified = false;
        for (const inst of cell.instances) {
          if (inst.cellName === from) {
            inst.cellName = to;
            modified = true;
          }
        }
        if (modified) {
          cell.revision += 1;
        }
      }
    });
  }

  execute(library: Library): Library {
    return this.swapName(library, this.oldName, this.newName);
  }

  undo(library: Library): Library {
    return this.swapName(library, this.newName, this.oldName);
  }
}

export class SetTopCellCommand implements Command {
  public readonly label: string;
  private prevTopCellName: string | null = null;

  constructor(private readonly nextTopCellName: string) {
    this.label = `Set top cell "${nextTopCellName}"`;
  }

  execute(library: Library): Library {
    getCellOrThrow(library, this.nextTopCellName);
    this.prevTopCellName = library.topCellName;
    return produce(library, (draft) => {
      draft.topCellName = this.nextTopCellName;
    });
  }

  undo(library: Library): Library {
    if (!this.prevTopCellName) {
      throw new Error('Cannot undo SetTopCellCommand before execute()');
    }
    const prev = this.prevTopCellName;
    return produce(library, (draft) => {
      draft.topCellName = prev;
    });
  }
}
