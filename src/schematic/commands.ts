/**
 * Undo/Redo command pattern for Schematic Composer mutations.
 * Zero DOM or React dependencies.
 */

import { produce } from 'immer';
import type {
  CustomSymbolDef,
  SchematicInstance,
  SchematicNetLabel,
  SchematicProject,
  SchematicSheet,
  WireSegment,
} from './types';

export interface SchematicCommand {
  readonly label: string;
  execute(project: SchematicProject): SchematicProject;
  undo(project: SchematicProject): SchematicProject;
}

export class AddSchInstanceCmd implements SchematicCommand {
  public readonly label: string;
  constructor(
    private readonly sheetName: string,
    private readonly inst: SchematicInstance,
  ) {
    this.label = `Add ${inst.refDes}`;
  }
  execute(project: SchematicProject): SchematicProject {
    return produce(project, (draft) => {
      draft.sheets[this.sheetName]?.instances.push(this.inst);
    });
  }
  undo(project: SchematicProject): SchematicProject {
    return produce(project, (draft) => {
      const s = draft.sheets[this.sheetName];
      if (s) s.instances = s.instances.filter((i) => i.id !== this.inst.id);
    });
  }
}

export class UpdateSchInstanceCmd implements SchematicCommand {
  public readonly label: string;
  private prev: SchematicInstance | null = null;
  constructor(
    private readonly sheetName: string,
    private readonly nextInst: SchematicInstance,
    label = 'Edit symbol',
  ) {
    this.label = label;
  }
  execute(project: SchematicProject): SchematicProject {
    const sheet = project.sheets[this.sheetName];
    const idx = sheet?.instances.findIndex((i) => i.id === this.nextInst.id) ?? -1;
    if (idx === -1 || !sheet) return project;
    this.prev = sheet.instances[idx] ?? null;
    return produce(project, (draft) => {
      const s = draft.sheets[this.sheetName];
      if (s) s.instances[idx] = this.nextInst;
    });
  }
  undo(project: SchematicProject): SchematicProject {
    const prev = this.prev;
    if (!prev) return project;
    return produce(project, (draft) => {
      const s = draft.sheets[this.sheetName];
      const idx = s?.instances.findIndex((i) => i.id === prev.id) ?? -1;
      if (s && idx !== -1) s.instances[idx] = prev;
    });
  }
}

export class AddWireCmd implements SchematicCommand {
  public readonly label = 'Draw wire';
  constructor(
    private readonly sheetName: string,
    private readonly wire: WireSegment,
  ) {}
  execute(project: SchematicProject): SchematicProject {
    return produce(project, (draft) => {
      draft.sheets[this.sheetName]?.wires.push(this.wire);
    });
  }
  undo(project: SchematicProject): SchematicProject {
    return produce(project, (draft) => {
      const s = draft.sheets[this.sheetName];
      if (s) s.wires = s.wires.filter((w) => w.id !== this.wire.id);
    });
  }
}

export class AddSchLabelCmd implements SchematicCommand {
  public readonly label: string;
  constructor(
    private readonly sheetName: string,
    private readonly lbl: SchematicNetLabel,
  ) {
    this.label = `Add label ${lbl.name}`;
  }
  execute(project: SchematicProject): SchematicProject {
    return produce(project, (draft) => {
      draft.sheets[this.sheetName]?.labels.push(this.lbl);
    });
  }
  undo(project: SchematicProject): SchematicProject {
    return produce(project, (draft) => {
      const s = draft.sheets[this.sheetName];
      if (s) s.labels = s.labels.filter((l) => l.id !== this.lbl.id);
    });
  }
}

export class DeleteSchItemsCmd implements SchematicCommand {
  public readonly label = 'Delete schematic items';
  private prevSheet: SchematicSheet | null = null;
  constructor(
    private readonly sheetName: string,
    private readonly ids: ReadonlySet<string>,
  ) {}
  execute(project: SchematicProject): SchematicProject {
    this.prevSheet = project.sheets[this.sheetName] ?? null;
    return produce(project, (draft) => {
      const s = draft.sheets[this.sheetName];
      if (!s) return;
      s.instances = s.instances.filter((i) => !this.ids.has(i.id));
      s.wires = s.wires.filter((w) => !this.ids.has(w.id));
      s.labels = s.labels.filter((l) => !this.ids.has(l.id));
    });
  }
  undo(project: SchematicProject): SchematicProject {
    const prev = this.prevSheet;
    if (!prev) return project;
    return produce(project, (draft) => {
      draft.sheets[this.sheetName] = prev as (typeof draft.sheets)[string];
    });
  }
}

export class CreateSymbolDefCmd implements SchematicCommand {
  public readonly label: string;
  constructor(private readonly def: CustomSymbolDef) {
    this.label = `Create symbol ${def.name}`;
  }
  execute(project: SchematicProject): SchematicProject {
    return produce(project, (draft) => {
      draft.customSymbols[this.def.name] = this.def as (typeof draft.customSymbols)[string];
    });
  }
  undo(project: SchematicProject): SchematicProject {
    return produce(project, (draft) => {
      Reflect.deleteProperty(draft.customSymbols, this.def.name);
    });
  }
}

export class SchematicUndoStack {
  private undoItems: SchematicCommand[] = [];
  private redoItems: SchematicCommand[] = [];

  get canUndo(): boolean {
    return this.undoItems.length > 0;
  }
  get canRedo(): boolean {
    return this.redoItems.length > 0;
  }

  execute(cmd: SchematicCommand, project: SchematicProject): SchematicProject {
    const next = cmd.execute(project);
    this.undoItems.push(cmd);
    this.redoItems = [];
    return next;
  }

  undo(project: SchematicProject): SchematicProject | null {
    const cmd = this.undoItems.pop();
    if (!cmd) return null;
    this.redoItems.push(cmd);
    return cmd.undo(project);
  }

  redo(project: SchematicProject): SchematicProject | null {
    const cmd = this.redoItems.pop();
    if (!cmd) return null;
    this.undoItems.push(cmd);
    return cmd.execute(project);
  }

  clear(): void {
    this.undoItems = [];
    this.redoItems = [];
  }
}
