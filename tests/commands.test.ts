import { describe, expect, it } from 'vitest';
import { createEmptyCell } from '../src/core/cell';
import {
  AddInstanceCommand,
  AddShapeCommand,
  CreateCellCommand,
  DeleteCellCommand,
  RemoveShapesCommand,
  RenameCellCommand,
  UndoStack,
  UpdateShapeCommand,
} from '../src/core/commands';
import { IDENTITY_TRANSFORM, makeRect } from '../src/core/geometry';
import { createDefaultLibrary } from '../src/core/stdcells';

describe('Command system and UndoStack', () => {
  it('executes, undoes, and redoes shape edits cleanly', () => {
    let lib = createDefaultLibrary();
    const stack = new UndoStack();

    const s1 = {
      id: 'shape_test_1',
      kind: 'rect' as const,
      layer: 'metal1' as const,
      rect: makeRect(0, 0, 500, 500),
    };
    lib = stack.execute(new AddShapeCommand('TOP', s1), lib);
    expect(lib.cells.TOP?.shapes).toHaveLength(1);
    expect(stack.canUndo).toBe(true);
    expect(stack.canRedo).toBe(false);

    const s1Moved = { ...s1, rect: makeRect(100, 100, 600, 600) };
    lib = stack.execute(new UpdateShapeCommand('TOP', s1.id, s1Moved), lib);
    expect(lib.cells.TOP?.shapes[0]).toEqual(s1Moved);

    const undo1 = stack.undo(lib);
    if (!undo1) throw new Error('Expected undo1');
    lib = undo1.library;
    expect(lib.cells.TOP?.shapes[0]).toEqual(s1);

    const undo2 = stack.undo(lib);
    if (!undo2) throw new Error('Expected undo2');
    lib = undo2.library;
    expect(lib.cells.TOP?.shapes).toHaveLength(0);
    expect(stack.canUndo).toBe(false);
    expect(stack.canRedo).toBe(true);

    const redo1 = stack.redo(lib);
    if (!redo1) throw new Error('Expected redo1');
    lib = redo1.library;
    expect(lib.cells.TOP?.shapes).toHaveLength(1);
  });

  it('groups commands inside transactions and supports rollback', () => {
    let lib = createDefaultLibrary();
    const stack = new UndoStack();

    stack.beginTransaction('Draw two metals');
    lib = stack.execute(
      new AddShapeCommand('TOP', {
        id: 't1',
        kind: 'rect',
        layer: 'metal1',
        rect: makeRect(0, 0, 300, 300),
      }),
      lib,
    );
    lib = stack.execute(
      new AddShapeCommand('TOP', {
        id: 't2',
        kind: 'rect',
        layer: 'metal2',
        rect: makeRect(100, 100, 400, 400),
      }),
      lib,
    );
    stack.commitTransaction();

    expect(lib.cells.TOP?.shapes).toHaveLength(2);
    expect(stack.undoLabels).toEqual(['Draw two metals']);

    const undone = stack.undo(lib);
    if (!undone) throw new Error('Expected undone');
    lib = undone.library;
    expect(lib.cells.TOP?.shapes).toHaveLength(0);

    // Rollback test
    stack.beginTransaction('Rolled back');
    lib = stack.execute(
      new AddShapeCommand('TOP', {
        id: 't3',
        kind: 'rect',
        layer: 'poly',
        rect: makeRect(0, 0, 200, 200),
      }),
      lib,
    );
    expect(lib.cells.TOP?.shapes).toHaveLength(1);
    lib = stack.rollbackTransaction(lib);
    expect(lib.cells.TOP?.shapes).toHaveLength(0);
    expect(stack.canUndo).toBe(false);
  });

  it('prevents cyclic instantiation and protects referenced/top cells', () => {
    let lib = createDefaultLibrary();
    const stack = new UndoStack();

    expect(() =>
      stack.execute(
        new AddInstanceCommand('INV', {
          id: 'bad_cycle',
          cellName: 'TOP',
          transform: IDENTITY_TRANSFORM,
        }),
        lib,
      ),
    ).toThrow(/Cyclic instantiation forbidden/);

    expect(() => stack.execute(new DeleteCellCommand('TOP'), lib)).toThrow(
      /Cannot delete top cell/,
    );
    expect(() => stack.execute(new DeleteCellCommand('INV'), lib)).toThrow(/still instantiated/);

    // RenameCellCommand updates instance references and undoes cleanly
    lib = stack.execute(new RenameCellCommand('INV', 'INVERTER_1X'), lib);
    expect(lib.cells.INV).toBeUndefined();
    expect(lib.cells.INVERTER_1X).toBeDefined();
    expect(lib.cells.TOP?.instances.some((i) => i.cellName === 'INVERTER_1X')).toBe(true);

    const undoneRename = stack.undo(lib);
    if (!undoneRename) throw new Error('Expected undoneRename');
    lib = undoneRename.library;
    expect(lib.cells.INV).toBeDefined();
    expect(lib.cells.TOP?.instances.some((i) => i.cellName === 'INV')).toBe(true);

    // Create + Delete unused cell + RemoveShapesCommand
    lib = stack.execute(new CreateCellCommand(createEmptyCell('SCRATCH')), lib);
    expect(lib.cells.SCRATCH).toBeDefined();
    lib = stack.execute(new DeleteCellCommand('SCRATCH'), lib);
    expect(lib.cells.SCRATCH).toBeUndefined();

    lib = stack.execute(
      new AddShapeCommand('TOP', {
        id: 'del_me',
        kind: 'rect',
        layer: 'metal1',
        rect: makeRect(0, 0, 300, 300),
      }),
      lib,
    );
    lib = stack.execute(new RemoveShapesCommand('TOP', ['del_me']), lib);
    expect(lib.cells.TOP?.shapes).toHaveLength(0);
    const undoneRemove = stack.undo(lib);
    if (!undoneRemove) throw new Error('Expected undoneRemove');
    lib = undoneRemove.library;
    expect(lib.cells.TOP?.shapes).toHaveLength(1);
  });
});
