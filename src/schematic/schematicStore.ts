import { create } from 'zustand';
import { castDraft, produce } from 'immer';
import { SchematicUndoStack, type SchematicCommand } from './commands';
import { createDefaultSchematicProject } from './defaults';
import type { SchematicProject, SchematicSheet, SymbolKind } from './types';

export type SchematicTool = 'select' | 'wire' | 'label' | 'place';

export interface SchematicStore {
  project: SchematicProject;
  activeTool: SchematicTool;
  placingKind: SymbolKind | null;
  placingSubcktName: string | null;
  selectedIds: readonly string[];
  highlightedNet: string | null;
  canUndo: boolean;
  canRedo: boolean;

  setTool: (tool: SchematicTool) => void;
  startPlacing: (kind: SymbolKind, subcktName?: string) => void;
  setActiveSheet: (name: string) => void;
  createSheet: (name: string) => void;
  setSelectedIds: (ids: readonly string[]) => void;
  setHighlightedNet: (net: string | null) => void;
  executeCommand: (cmd: SchematicCommand) => void;
  undo: () => void;
  redo: () => void;
  loadProject: (proj: SchematicProject) => void;
}

const schUndoStack = new SchematicUndoStack();

export const useSchematicStore = create<SchematicStore>((set, get) => ({
  project: createDefaultSchematicProject(),
  activeTool: 'select',
  placingKind: null,
  placingSubcktName: null,
  selectedIds: [],
  highlightedNet: null,
  canUndo: false,
  canRedo: false,

  setTool: (tool) => {
    set({ activeTool: tool, placingKind: null, placingSubcktName: null });
  },

  startPlacing: (kind, subcktName) => {
    set({
      activeTool: 'place',
      placingKind: kind,
      placingSubcktName: subcktName ?? null,
    });
  },

  setActiveSheet: (name) => {
    if (!get().project.sheets[name]) return;
    set((s) => ({
      project: { ...s.project, activeSheetName: name },
      selectedIds: [],
      highlightedNet: null,
    }));
  },

  createSheet: (name) => {
    const clean = name.trim();
    if (!clean || get().project.sheets[clean]) return;
    const empty: SchematicSheet = { name: clean, instances: [], wires: [], labels: [] };
    set((s) => ({
      project: produce(s.project, (draft) => {
        draft.sheets[clean] = castDraft(empty);
        draft.activeSheetName = clean;
      }),
      selectedIds: [],
    }));
  },

  setSelectedIds: (ids) => {
    set({ selectedIds: ids });
  },

  setHighlightedNet: (net) => {
    set({ highlightedNet: net });
  },

  executeCommand: (cmd) => {
    const next = schUndoStack.execute(cmd, get().project);
    set({
      project: next,
      canUndo: schUndoStack.canUndo,
      canRedo: schUndoStack.canRedo,
    });
  },

  undo: () => {
    const next = schUndoStack.undo(get().project);
    if (!next) return;
    set({
      project: next,
      canUndo: schUndoStack.canUndo,
      canRedo: schUndoStack.canRedo,
    });
  },

  redo: () => {
    const next = schUndoStack.redo(get().project);
    if (!next) return;
    set({
      project: next,
      canUndo: schUndoStack.canUndo,
      canRedo: schUndoStack.canRedo,
    });
  },

  loadProject: (proj) => {
    schUndoStack.clear();
    set({
      project: proj,
      selectedIds: [],
      highlightedNet: null,
      canUndo: false,
      canRedo: false,
    });
  },
}));
