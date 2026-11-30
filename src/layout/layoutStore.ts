/**
 * Zustand store for interactive Layout Editor state (tool, active layer, viewport,
 * selection, hierarchy breadcrumbs, clipboard, rulers, and Phase 3/4 overlay hooks).
 */

import { create } from 'zustand';
import { makeRect, type Instance, type LayerId, type Point, type Rect, type Shape } from '../core';
import type { SelectionItem } from './operations';
import type { OverlayMarker, RulerLine } from './renderer';
import { DEFAULT_VIEWPORT, type Viewport } from './viewport';

export type LayoutTool =
  'select' | 'move' | 'rect' | 'polygon' | 'path' | 'label' | 'ruler' | 'stretch';

export interface HierarchyFrame {
  readonly cellName: string;
  readonly instanceId: string;
}

export interface LayoutClipboard {
  readonly shapes: readonly Shape[];
  readonly instances: readonly Instance[];
}

export interface LayoutEditorStore {
  activeTool: LayoutTool;
  activeLayer: LayerId;
  pathWidthDbu: number;
  viewport: Viewport;
  hierarchyStack: readonly HierarchyFrame[];
  maxHierarchyDepth: number;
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
  rightInspectorTab: 'props' | 'drc' | 'extract';

  setTool: (tool: LayoutTool) => void;
  setActiveLayer: (layer: LayerId) => void;
  setPathWidthDbu: (width: number) => void;
  setViewport: (vp: Viewport) => void;
  setCursorWorld: (pt: Point) => void;
  setSelectedItems: (items: readonly SelectionItem[]) => void;
  toggleSelectedItem: (item: SelectionItem) => void;
  clearSelection: () => void;
  pushHierarchy: (frame: HierarchyFrame) => void;
  popHierarchyTo: (index: number) => void;
  resetHierarchy: () => void;
  setMaxHierarchyDepth: (depth: number) => void;
  setClipboard: (clip: LayoutClipboard | null) => void;
  addRuler: (a: Point, b: Point) => void;
  clearRulers: () => void;
  setPlacingCellName: (cellName: string | null) => void;
  setDrcMarkers: (markers: readonly OverlayMarker[]) => void;
  setHighlightedNet: (netName: string | null, rects: readonly Rect[]) => void;
  setShowShortcutsModal: (open: boolean) => void;
  setShowArrayModal: (open: boolean) => void;
  setShowNumericMoveModal: (open: boolean) => void;
  setRightInspectorTab: (tab: 'props' | 'drc' | 'extract') => void;
}

let rulerSeq = 0;

export const useLayoutStore = create<LayoutEditorStore>((set) => ({
  activeTool: 'select',
  activeLayer: 'metal1',
  pathWidthDbu: 230,
  viewport: DEFAULT_VIEWPORT,
  hierarchyStack: [],
  maxHierarchyDepth: 4,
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
  setCursorWorld: (pt) => {
    set({ cursorWorld: pt });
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
