/**
 * Zustand store for interactive Layout Editor state (tool, active layer, viewport,
 * selection, overlays, docks, snap settings, and modals).
 */

import { create } from 'zustand';
import { makeRect, type Instance, type LayerId, type Point, type Rect, type Shape } from '../core';
import type { SelectionItem } from './operations';
import type { OverlayMarker, RulerLine } from './renderer';
import { DEFAULT_VIEWPORT, type ScreenSize, type SnapKind, type Viewport } from './viewport';

export type LayoutTool =
  | 'select'
  | 'move'
  | 'rect'
  | 'polygon'
  | 'path'
  | 'via'
  | 'erase'
  | 'cut'
  | 'label'
  | 'probe'
  | 'ruler'
  | 'stretch';

export interface InputDebugInfo {
  readonly rawClientX: number;
  readonly rawClientY: number;
  readonly canvasX: number;
  readonly canvasY: number;
  readonly worldX: number;
  readonly worldY: number;
  readonly snappedX: number;
  readonly snappedY: number;
  readonly snapKind: SnapKind;
  readonly zoomScale: number;
  readonly dpr: number;
}

export interface HierarchyFrame {
  readonly cellName: string;
  readonly instanceId: string;
}

export interface LayoutClipboard {
  readonly shapes: readonly Shape[];
  readonly instances: readonly Instance[];
}

export type InspectorDockTab = 'props' | 'hier' | 'ports' | 'drc' | 'view' | 'extract';

export interface LayoutEditorStore {
  activeTool: LayoutTool;
  activeLayer: LayerId;
  pathWidthDbu: number;
  viewport: Viewport;
  canvasSize: ScreenSize;
  snapStepLambda: number;
  showGrid: boolean;
  showNetNames: boolean;
  showDrcMarkers: boolean;
  showPinLabels: boolean;
  leftDockOpen: boolean;
  rightDockOpen: boolean;
  leftDockWidth: number;
  rightDockWidth: number;
  hierarchyStack: readonly HierarchyFrame[];
  maxHierarchyDepth: number;
  editInPlace: boolean;
  selectedItems: readonly SelectionItem[];
  clipboard: LayoutClipboard | null;
  rulers: readonly RulerLine[];
  placingCellName: string | null;
  cursorWorld: Point;
  drcMarkers: readonly OverlayMarker[];
  highlightedNetName: string | null;
  highlightedNetRects: readonly Rect[];
  showShortcutsModal: boolean;
  showArrayModal: boolean;
  showNumericMoveModal: boolean;
  showPcellModal: boolean;
  showLvsModal: boolean;
  showInputDebug: boolean;
  inputDebugInfo: InputDebugInfo | null;
  rightInspectorTab: InspectorDockTab;

  setTool: (tool: LayoutTool) => void;
  setActiveLayer: (layer: LayerId) => void;
  setPathWidthDbu: (width: number) => void;
  setViewport: (vp: Viewport) => void;
  setCanvasSize: (size: ScreenSize) => void;
  setSnapStepLambda: (step: number) => void;
  toggleOverlayFlag: (
    key: 'showGrid' | 'showNetNames' | 'showDrcMarkers' | 'showPinLabels',
  ) => void;
  setDockOpen: (side: 'left' | 'right', open: boolean) => void;
  setDockWidth: (side: 'left' | 'right', width: number) => void;
  setCursorWorld: (pt: Point) => void;
  toggleInputDebug: () => void;
  setInputDebugInfo: (info: InputDebugInfo | null) => void;
  setSelectedItems: (items: readonly SelectionItem[]) => void;
  toggleSelectedItem: (item: SelectionItem) => void;
  clearSelection: () => void;
  pushHierarchy: (frame: HierarchyFrame) => void;
  popHierarchyTo: (index: number) => void;
  resetHierarchy: () => void;
  setMaxHierarchyDepth: (depth: number) => void;
  setEditInPlace: (val: boolean) => void;
  setClipboard: (clip: LayoutClipboard | null) => void;
  addRuler: (a: Point, b: Point) => void;
  clearRulers: () => void;
  setPlacingCellName: (cellName: string | null) => void;
  setDrcMarkers: (markers: readonly OverlayMarker[]) => void;
  setHighlightedNet: (netName: string | null, rects: readonly Rect[]) => void;
  setShowShortcutsModal: (open: boolean) => void;
  setShowArrayModal: (open: boolean) => void;
  setShowNumericMoveModal: (open: boolean) => void;
  setShowPcellModal: (open: boolean) => void;
  setShowLvsModal: (open: boolean) => void;
  setRightInspectorTab: (tab: InspectorDockTab) => void;
}

let rulerSeq = 0;

export const useLayoutStore = create<LayoutEditorStore>((set) => ({
  activeTool: 'select',
  activeLayer: 'metal1',
  pathWidthDbu: 225,
  viewport: DEFAULT_VIEWPORT,
  canvasSize: { width: 800, height: 500 },
  snapStepLambda: 0.5,
  showGrid: true,
  showNetNames: true,
  showDrcMarkers: true,
  showPinLabels: true,
  leftDockOpen: true,
  rightDockOpen: true,
  leftDockWidth: 208,
  rightDockWidth: 228,
  hierarchyStack: [],
  maxHierarchyDepth: 4,
  editInPlace: true,
  selectedItems: [],
  clipboard: null,
  rulers: [],
  placingCellName: null,
  cursorWorld: { x: 0, y: 0 },
  drcMarkers: [],
  highlightedNetName: null,
  highlightedNetRects: [],
  showShortcutsModal: false,
  showArrayModal: false,
  showNumericMoveModal: false,
  showPcellModal: false,
  showLvsModal: false,
  showInputDebug: false,
  inputDebugInfo: null,
  rightInspectorTab: 'props',

  setTool: (tool) => {
    set({ activeTool: tool, placingCellName: null });
  },
  setActiveLayer: (layer) => {
    set({ activeLayer: layer });
  },
  setPathWidthDbu: (width) => {
    set({ pathWidthDbu: Math.max(10, Math.round(width)) });
  },
  setViewport: (vp) => {
    set({ viewport: vp });
  },
  setCanvasSize: (canvasSize) => {
    set({ canvasSize });
  },
  setSnapStepLambda: (snapStepLambda) => {
    set({ snapStepLambda: Math.max(0.1, snapStepLambda) });
  },
  toggleOverlayFlag: (key) => {
    set((s) => ({ [key]: !s[key] }));
  },
  setDockOpen: (side, open) => {
    set(side === 'left' ? { leftDockOpen: open } : { rightDockOpen: open });
  },
  setDockWidth: (side, width) => {
    const clamped = Math.max(180, Math.min(360, Math.round(width)));
    set(side === 'left' ? { leftDockWidth: clamped } : { rightDockWidth: clamped });
  },
  setCursorWorld: (pt) => {
    set({ cursorWorld: pt });
  },
  toggleInputDebug: () => {
    set((s) => ({ showInputDebug: !s.showInputDebug }));
  },
  setInputDebugInfo: (inputDebugInfo) => {
    set({ inputDebugInfo });
  },
  setSelectedItems: (items) => {
    set({ selectedItems: items });
  },
  toggleSelectedItem: (item) => {
    set((state) => {
      const exists = state.selectedItems.some((s) => s.kind === item.kind && s.id === item.id);
      if (exists) {
        return {
          selectedItems: state.selectedItems.filter(
            (s) => !(s.kind === item.kind && s.id === item.id),
          ),
        };
      }
      return { selectedItems: [...state.selectedItems, item] };
    });
  },
  clearSelection: () => {
    set({ selectedItems: [] });
  },
  pushHierarchy: (frame) => {
    set((state) => ({
      hierarchyStack: [...state.hierarchyStack, frame],
      selectedItems: [],
    }));
  },
  popHierarchyTo: (index) => {
    set((state) => ({
      hierarchyStack: index < 0 ? [] : state.hierarchyStack.slice(0, index + 1),
      selectedItems: [],
    }));
  },
  resetHierarchy: () => {
    set({ hierarchyStack: [], selectedItems: [] });
  },
  setMaxHierarchyDepth: (depth) => {
    set({ maxHierarchyDepth: Math.max(0, Math.min(16, depth)) });
  },
  setEditInPlace: (editInPlace) => {
    set({ editInPlace });
  },
  setClipboard: (clip) => {
    set({ clipboard: clip });
  },
  addRuler: (a, b) => {
    set((state) => ({
      rulers: [...state.rulers, { id: `ruler_${++rulerSeq}`, a, b }],
    }));
  },
  clearRulers: () => {
    set({ rulers: [] });
  },
  setPlacingCellName: (cellName) => {
    set({ placingCellName: cellName, activeTool: 'select' });
  },
  setDrcMarkers: (markers) => {
    set({ drcMarkers: markers });
  },
  setHighlightedNet: (netName, rects) => {
    set({ highlightedNetName: netName, highlightedNetRects: rects });
  },
  setShowShortcutsModal: (open) => {
    set({ showShortcutsModal: open });
  },
  setShowArrayModal: (open) => {
    set({ showArrayModal: open });
  },
  setShowNumericMoveModal: (open) => {
    set({ showNumericMoveModal: open });
  },
  setShowPcellModal: (showPcellModal) => {
    set({ showPcellModal });
  },
  setShowLvsModal: (showLvsModal) => {
    set({ showLvsModal });
  },
  setRightInspectorTab: (tab) => {
    set({ rightInspectorTab: tab });
  },
}));

export function zoomViewportToRect(rect: Rect): Viewport {
  const cx = Math.round((rect.x1 + rect.x2) / 2);
  const cy = Math.round((rect.y1 + rect.y2) / 2);
  const padded = makeRect(rect.x1 - 400, rect.y1 - 400, rect.x2 + 400, rect.y2 + 400);
  const span = Math.max(400, padded.x2 - padded.x1, padded.y2 - padded.y1);
  return {
    centerX: cx,
    centerY: cy,
    scale: Math.max(0.05, Math.min(0.6, 320 / span)),
  };
}
