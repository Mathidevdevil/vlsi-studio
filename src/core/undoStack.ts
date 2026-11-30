/**
 * Command interface, CompositeCommand, and UndoStack with transaction grouping.
 * Zero DOM or React dependencies.
 */

import type { Library } from './cell';

export interface Command {
  readonly label: string;
  execute(library: Library): Library;
  undo(library: Library): Library;
}

export class CompositeCommand implements Command {
  constructor(
    public readonly label: string,
    private readonly commands: readonly Command[],
  ) {}

  execute(library: Library): Library {
    let current = library;
    for (const cmd of this.commands) {
      current = cmd.execute(current);
    }
    return current;
  }

  undo(library: Library): Library {
    let current = library;
    for (let i = this.commands.length - 1; i >= 0; i--) {
      const cmd = this.commands[i];
      if (cmd) {
        current = cmd.undo(current);
      }
    }
    return current;
  }
}

export class UndoStack {
  private undoItems: Command[] = [];
  private redoItems: Command[] = [];
  private transaction: { label: string; commands: Command[] } | null = null;

  constructor(private readonly maxHistory = 200) {}

  get canUndo(): boolean {
    return this.undoItems.length > 0 && this.transaction === null;
  }

  get canRedo(): boolean {
    return this.redoItems.length > 0 && this.transaction === null;
  }

  get inTransaction(): boolean {
    return this.transaction !== null;
  }

  get undoLabels(): readonly string[] {
    return this.undoItems.map((c) => c.label);
  }

  get redoLabels(): readonly string[] {
    return this.redoItems.map((c) => c.label);
  }

  execute(command: Command, library: Library): Library {
    const nextLibrary = command.execute(library);
    if (this.transaction) {
      this.transaction.commands.push(command);
      return nextLibrary;
    }
    this.pushUndo(command);
    this.redoItems = [];
    return nextLibrary;
  }

  beginTransaction(label: string): void {
    if (this.transaction) {
      throw new Error(
        `Already inside transaction "${this.transaction.label}"; nested transactions are not supported`,
      );
    }
    this.transaction = { label, commands: [] };
  }

  commitTransaction(): void {
    if (!this.transaction) {
      throw new Error('No active transaction to commit');
    }
    const { label, commands } = this.transaction;
    this.transaction = null;
    if (commands.length === 0) return;
    const grouped =
      commands.length === 1 && commands[0] ? commands[0] : new CompositeCommand(label, commands);
    this.pushUndo(grouped);
    this.redoItems = [];
  }

  rollbackTransaction(library: Library): Library {
    if (!this.transaction) {
      throw new Error('No active transaction to rollback');
    }
    const { commands } = this.transaction;
    this.transaction = null;
    let current = library;
    for (let i = commands.length - 1; i >= 0; i--) {
      const cmd = commands[i];
      if (cmd) {
        current = cmd.undo(current);
      }
    }
    return current;
  }

  undo(library: Library): { library: Library; command: Command } | null {
    if (this.transaction) {
      throw new Error('Cannot undo while a transaction is active');
    }
    const cmd = this.undoItems.pop();
    if (!cmd) return null;
    const nextLibrary = cmd.undo(library);
    this.redoItems.push(cmd);
    return { library: nextLibrary, command: cmd };
  }

  redo(library: Library): { library: Library; command: Command } | null {
    if (this.transaction) {
      throw new Error('Cannot redo while a transaction is active');
    }
    const cmd = this.redoItems.pop();
    if (!cmd) return null;
    const nextLibrary = cmd.execute(library);
    this.undoItems.push(cmd);
    return { library: nextLibrary, command: cmd };
  }

  clear(): void {
    this.undoItems = [];
    this.redoItems = [];
    this.transaction = null;
  }

  private pushUndo(command: Command): void {
    this.undoItems.push(command);
    if (this.undoItems.length > this.maxHistory) {
      this.undoItems.shift();
    }
  }
}
