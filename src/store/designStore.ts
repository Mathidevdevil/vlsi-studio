import { create } from 'zustand';
import {
  CreateCellCommand,
  FlattenCache,
  SetTopCellCommand,
  UndoStack,
  createEmptyCell,
  type Command,
  type Library,
  type TechFile,
} from '../core';
import { DEFAULT_PDK_ID, getPdkById, pdkToTechFile } from '../data/pdks';
import { buildTemplateWorkspace } from '../data/templates';
import { getStudioTheme, loadSavedThemeId, saveThemeId, type StudioThemeId } from '../data/themes';

export type StudioTab =
  'layout' | 'schematic' | 'rtl2gds' | 'simulate' | 'physics' | 'docs' | 'about';
export type PhysicsSubTab = 'mosfet' | 'bands' | 'stack';
export type ThemeMode = 'dark' | 'light';
export type CoordUnit = 'um' | 'lambda';

export interface DesignStore {
  pdkId: string;
  library: Library;
  tech: TechFile;
  activeCellName: string;
  activeTab: StudioTab;
  physicsSubTab: PhysicsSubTab;
  studioTheme: StudioThemeId;
  theme: ThemeMode;
  zenMode: boolean;
  selectedTemplateId: string;
  coordUnit: CoordUnit;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
  lastError: string | null;
  simulatorNetlist: string;

  setActiveTab: (tab: StudioTab) => void;
  setPhysicsSubTab: (subTab: PhysicsSubTab) => void;
  setSimulatorNetlist: (netlist: string) => void;
  setActiveCell: (cellName: string) => void;
  setStudioTheme: (id: StudioThemeId) => void;
  toggleTheme: () => void;
  setZenMode: (val: boolean) => void;
  toggleZenMode: () => void;
  setPdk: (pdkId: string) => void;
  setSelectedTemplateId: (templateId: string) => void;
  setCoordUnit: (unit: CoordUnit) => void;
  clearError: () => void;
  toggleLayerVisible: (layerId: keyof TechFile['layers']) => void;
  toggleLayerSelectable: (layerId: keyof TechFile['layers']) => void;
  setTechRules: (rules: TechFile['rules']) => void;

  executeCommand: (cmd: Command) => void;
  beginTransaction: (label: string) => void;
  commitTransaction: () => void;
  rollbackTransaction: () => void;
  undo: () => void;
  redo: () => void;

  createCell: (name: string) => void;
  setTopCell: (name: string) => void;
  loadLibrary: (library: Library) => void;
  resetToDefaultLibrary: () => void;
}

const undoStack = new UndoStack();
export const sharedFlattenCache = new FlattenCache();

function syncHistoryFlags(): Pick<DesignStore, 'canUndo' | 'canRedo' | 'undoLabel' | 'redoLabel'> {
  const uLabels = undoStack.undoLabels;
  const rLabels = undoStack.redoLabels;
  return {
    canUndo: undoStack.canUndo,
    canRedo: undoStack.canRedo,
    undoLabel: uLabels[uLabels.length - 1] ?? null,
    redoLabel: rLabels[rLabels.length - 1] ?? null,
  };
}

const defaultPdk = getPdkById(DEFAULT_PDK_ID);
const initialWorkspace = buildTemplateWorkspace('blank', defaultPdk);
const initialThemeId = loadSavedThemeId();

export const useDesignStore = create<DesignStore>((set, get) => ({
  pdkId: defaultPdk.id,
  library: initialWorkspace.library,
  tech: pdkToTechFile(defaultPdk),
  activeCellName: initialWorkspace.library.topCellName,
  activeTab: 'layout',
  physicsSubTab: 'mosfet',
  studioTheme: initialThemeId,
  theme: getStudioTheme(initialThemeId).isLight ? 'light' : 'dark',
  zenMode: false,
  selectedTemplateId: 'blank',
  coordUnit: 'lambda',
  ...syncHistoryFlags(),
  lastError: null,
  simulatorNetlist: '',

  setActiveTab: (tab) => {
    set({ activeTab: tab });
  },

  setPhysicsSubTab: (physicsSubTab) => {
    set({ physicsSubTab });
  },

  setSimulatorNetlist: (netlist) => {
    set({ simulatorNetlist: netlist });
  },

  setActiveCell: (cellName) => {
    const { library } = get();
    if (!library.cells[cellName]) {
      set({ lastError: `Cell "${cellName}" does not exist` });
      return;
    }
    set({ activeCellName: cellName, lastError: null });
  },

  setStudioTheme: (studioTheme) => {
    saveThemeId(studioTheme);
    const spec = getStudioTheme(studioTheme);
    set({ studioTheme, theme: spec.isLight ? 'light' : 'dark' });
  },

  toggleTheme: () => {
    const cur = get().studioTheme;
    const next: StudioThemeId = cur === 'paper-light' ? 'dark-silicon' : 'paper-light';
    get().setStudioTheme(next);
  },

  setZenMode: (zenMode) => {
    set({ zenMode });
  },

  toggleZenMode: () => {
    set((s) => ({ zenMode: !s.zenMode }));
  },

  setPdk: (pdkId) => {
    const pdk = getPdkById(pdkId);
    const nextTech = pdkToTechFile(pdk);
    sharedFlattenCache.clear();
    set((s) => ({
      pdkId: pdk.id,
      tech: nextTech,
      library: { ...s.library, techName: nextTech.name },
    }));
  },

  setSelectedTemplateId: (selectedTemplateId) => {
    set({ selectedTemplateId });
  },

  setCoordUnit: (unit) => {
    set({ coordUnit: unit });
  },

  clearError: () => {
    set({ lastError: null });
  },

  toggleLayerVisible: (layerId) => {
    set((state) => {
      const cur = state.tech.layers[layerId];
      return {
        tech: {
          ...state.tech,
          layers: {
            ...state.tech.layers,
            [layerId]: { ...cur, visible: !cur.visible },
          },
        },
      };
    });
  },

  toggleLayerSelectable: (layerId) => {
    set((state) => {
      const cur = state.tech.layers[layerId];
      return {
        tech: {
          ...state.tech,
          layers: {
            ...state.tech.layers,
            [layerId]: { ...cur, selectable: !cur.selectable },
          },
        },
      };
    });
  },

  setTechRules: (rules) => {
    set((state) => ({
      tech: { ...state.tech, rules },
    }));
  },

  executeCommand: (cmd) => {
    try {
      const nextLibrary = undoStack.execute(cmd, get().library);
      set({ library: nextLibrary, ...syncHistoryFlags(), lastError: null });
    } catch (err) {
      set({ lastError: err instanceof Error ? err.message : String(err) });
    }
  },

  beginTransaction: (label) => {
    try {
      undoStack.beginTransaction(label);
    } catch (err) {
      set({ lastError: err instanceof Error ? err.message : String(err) });
    }
  },

  commitTransaction: () => {
    try {
      undoStack.commitTransaction();
      set({ ...syncHistoryFlags(), lastError: null });
    } catch (err) {
      set({ lastError: err instanceof Error ? err.message : String(err) });
    }
  },

  rollbackTransaction: () => {
    try {
      const nextLibrary = undoStack.rollbackTransaction(get().library);
      set({ library: nextLibrary, ...syncHistoryFlags(), lastError: null });
    } catch (err) {
      set({ lastError: err instanceof Error ? err.message : String(err) });
    }
  },

  undo: () => {
    try {
      const result = undoStack.undo(get().library);
      if (!result) return;
      const nextActive = result.library.cells[get().activeCellName]
        ? get().activeCellName
        : result.library.topCellName;
      set({
        library: result.library,
        activeCellName: nextActive,
        ...syncHistoryFlags(),
        lastError: null,
      });
    } catch (err) {
      set({ lastError: err instanceof Error ? err.message : String(err) });
    }
  },

  redo: () => {
    try {
      const result = undoStack.redo(get().library);
      if (!result) return;
      const nextActive = result.library.cells[get().activeCellName]
        ? get().activeCellName
        : result.library.topCellName;
      set({
        library: result.library,
        activeCellName: nextActive,
        ...syncHistoryFlags(),
        lastError: null,
      });
    } catch (err) {
      set({ lastError: err instanceof Error ? err.message : String(err) });
    }
  },

  createCell: (name) => {
    const trimmed = name.trim();
    if (!trimmed) {
      set({ lastError: 'Cell name cannot be empty' });
      return;
    }
    get().executeCommand(new CreateCellCommand(createEmptyCell(trimmed)));
    if (!get().lastError) {
      set({ activeCellName: trimmed });
    }
  },

  setTopCell: (name) => {
    get().executeCommand(new SetTopCellCommand(name));
  },

  loadLibrary: (library) => {
    undoStack.clear();
    sharedFlattenCache.clear();
    set({
      library,
      activeCellName: library.topCellName,
      ...syncHistoryFlags(),
      lastError: null,
    });
  },

  resetToDefaultLibrary: () => {
    const pdk = getPdkById(get().pdkId);
    const fresh = buildTemplateWorkspace('blank', pdk);
    undoStack.clear();
    sharedFlattenCache.clear();
    set({
      library: fresh.library,
      selectedTemplateId: 'blank',
      activeCellName: fresh.library.topCellName,
      ...syncHistoryFlags(),
      lastError: null,
    });
  },
}));
