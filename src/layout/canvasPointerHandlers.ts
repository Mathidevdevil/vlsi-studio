import type { Cell, Command, LayerId, Library, Point, Rect, TechFile } from '../core';
import {
  AddLabelCommand,
  AddPortCommand,
  AddShapeCommand,
  UpdateInstanceTransformCommand,
  UpdateShapeCommand,
  composeTransforms,
  makeRect,
  makeTransform,
  transformShape,
} from '../core';
import { nextLayoutId } from './actions';
import type { LayoutTool } from './layoutStore';
import {
  pathToRects,
  polygonFromOrthogonalPoints,
  selectByBox,
  type SelectionItem,
} from './operations';
import type { ActiveDrawPreview } from './renderer';
import { screenToWorldRect, type ScreenSize, type Viewport } from './viewport';

export interface DragState {
  mode: 'pan' | 'rubberband' | 'rect' | 'move' | 'ruler' | 'stretch';
  startScreen: { x: number; y: number };
  startWorld: Point;
  lastWorld: Point;
  startViewport?: Viewport;
  stretchEdge?: 'left' | 'right' | 'top' | 'bottom';
  stretchShapeId?: string;
}

export function orthoSnapNextPoint(prev: Point | undefined, target: Point): Point {
  if (!prev) return target;
  return Math.abs(target.x - prev.x) >= Math.abs(target.y - prev.y)
    ? { x: target.x, y: prev.y }
    : { x: prev.x, y: target.y };
}

export function commitPolylineShape(
  cellName: string,
  activeTool: LayoutTool,
  activeLayer: LayerId,
  pathWidthDbu: number,
  pts: readonly Point[],
  executeCommand: (cmd: Command) => void,
  beginTransaction: (label: string) => void,
  commitTransaction: () => void,
): void {
  if (pts.length < 2) return;
  if (activeTool === 'path') {
    const rects = pathToRects(pts, pathWidthDbu);
    if (rects.length > 0) {
      beginTransaction('Draw path');
      for (const r of rects) {
        executeCommand(
          new AddShapeCommand(cellName, {
            id: nextLayoutId('pth'),
            kind: 'rect',
            layer: activeLayer,
            rect: r,
          }),
        );
      }
      commitTransaction();
    }
  } else if (activeTool === 'polygon') {
    const poly = polygonFromOrthogonalPoints(pts);
    if (poly) {
      executeCommand(
        new AddShapeCommand(cellName, {
          id: nextLayoutId('pol'),
          kind: 'polygon',
          layer: activeLayer,
          polygon: poly,
        }),
      );
    }
  }
}

export function computeDragPreview(
  drag: DragState,
  sx: number,
  sy: number,
  snappedPoint: Point,
  viewport: Viewport,
  size: ScreenSize,
  activeLayer: LayerId,
  setViewport: (vp: Viewport) => void,
): ActiveDrawPreview | null {
  if (drag.mode === 'pan' && drag.startViewport) {
    const dxPx = sx - drag.startScreen.x;
    const dyPx = sy - drag.startScreen.y;
    setViewport({
      scale: drag.startViewport.scale,
      centerX: drag.startViewport.centerX - dxPx / drag.startViewport.scale,
      centerY: drag.startViewport.centerY + dyPx / drag.startViewport.scale,
    });
    return null;
  }
  if (drag.mode === 'rect') {
    drag.lastWorld = snappedPoint;
    return {
      kind: 'rect',
      layer: activeLayer,
      rect: makeRect(drag.startWorld.x, drag.startWorld.y, snappedPoint.x, snappedPoint.y),
    };
  }
  if (drag.mode === 'rubberband') {
    return {
      kind: 'rubberband',
      rect: screenToWorldRect(viewport, size, drag.startScreen.x, drag.startScreen.y, sx, sy),
      crossingMode: sx < drag.startScreen.x,
    };
  }
  if (drag.mode === 'ruler' || drag.mode === 'move' || drag.mode === 'stretch') {
    drag.lastWorld = snappedPoint;
    return {
      kind: 'ruler',
      points: [drag.startWorld, snappedPoint],
    };
  }
  return null;
}

export interface FinishDragContext {
  drag: DragState;
  cell: Cell;
  library: Library;
  tech: TechFile;
  sx: number;
  sy: number;
  viewport: Viewport;
  size: ScreenSize;
  activeLayer: LayerId;
  selectedItems: readonly SelectionItem[];
  snappedPoint: Point;
  executeCommand: (cmd: Command) => void;
  beginTransaction: (label: string) => void;
  commitTransaction: () => void;
  setSelectedItems: (items: readonly SelectionItem[]) => void;
  addRuler: (a: Point, b: Point) => void;
}

export function finishDragInteraction(ctx: FinishDragContext): void {
  const { drag, cell, library, tech, sx, sy, viewport, size, snappedPoint } = ctx;
  if (drag.mode === 'rect') {
    const r = makeRect(drag.startWorld.x, drag.startWorld.y, snappedPoint.x, snappedPoint.y);
    if (r.x2 - r.x1 > 0 && r.y2 - r.y1 > 0) {
      ctx.executeCommand(
        new AddShapeCommand(cell.name, {
          id: nextLayoutId('rct'),
          kind: 'rect',
          layer: ctx.activeLayer,
          rect: r,
        }),
      );
    }
  } else if (drag.mode === 'rubberband') {
    const box = screenToWorldRect(viewport, size, drag.startScreen.x, drag.startScreen.y, sx, sy);
    const mode = sx < drag.startScreen.x ? 'crossing' : 'window';
    ctx.setSelectedItems(selectByBox(cell, library, tech, box, mode));
  } else if (drag.mode === 'move') {
    const dx = snappedPoint.x - drag.startWorld.x;
    const dy = snappedPoint.y - drag.startWorld.y;
    if (dx !== 0 || dy !== 0) {
      const shapeIds = new Set(
        ctx.selectedItems.filter((i) => i.kind === 'shape').map((i) => i.id),
      );
      const instIds = new Set(
        ctx.selectedItems.filter((i) => i.kind === 'instance').map((i) => i.id),
      );
      const t = makeTransform(dx, dy, 0, false);
      ctx.beginTransaction('Move');
      for (const s of cell.shapes) {
        if (shapeIds.has(s.id)) {
          ctx.executeCommand(new UpdateShapeCommand(cell.name, s.id, transformShape(s, t), 'Move'));
        }
      }
      for (const inst of cell.instances) {
        if (instIds.has(inst.id)) {
          ctx.executeCommand(
            new UpdateInstanceTransformCommand(
              cell.name,
              inst.id,
              composeTransforms(t, inst.transform),
              'Move instance',
            ),
          );
        }
      }
      ctx.commitTransaction();
    }
  } else if (drag.mode === 'stretch' && drag.stretchShapeId && drag.stretchEdge) {
    const target = cell.shapes.find((s) => s.id === drag.stretchShapeId);
    if (target && target.kind === 'rect') {
      const dx = snappedPoint.x - drag.startWorld.x;
      const dy = snappedPoint.y - drag.startWorld.y;
      const r: Rect = target.rect;
      const nextRect = makeRect(
        drag.stretchEdge === 'left' ? r.x1 + dx : r.x1,
        drag.stretchEdge === 'bottom' ? r.y1 + dy : r.y1,
        drag.stretchEdge === 'right' ? r.x2 + dx : r.x2,
        drag.stretchEdge === 'top' ? r.y2 + dy : r.y2,
      );
      if (nextRect.x2 - nextRect.x1 > 0 && nextRect.y2 - nextRect.y1 > 0) {
        ctx.executeCommand(
          new UpdateShapeCommand(
            cell.name,
            target.id,
            { ...target, rect: nextRect },
            'Stretch edge',
          ),
        );
      }
    }
  } else if (drag.mode === 'ruler') {
    if (drag.startWorld.x !== snappedPoint.x || drag.startWorld.y !== snappedPoint.y) {
      ctx.addRuler(drag.startWorld, snappedPoint);
    }
  }
}

export function promptAndPlaceLabelOrPort(
  cellName: string,
  activeLayer: LayerId,
  pos: Point,
  executeCommand: (cmd: Command) => void,
): void {
  const text = window.prompt('Enter label / port name (e.g. A, Y, VDD):', 'NET1');
  if (!text || !text.trim()) return;
  const clean = text.trim();
  if (window.confirm('Create as a Port on the active layer? (Cancel = text label only)')) {
    executeCommand(
      new AddPortCommand(cellName, {
        id: nextLayoutId('prt'),
        name: clean,
        layer: activeLayer,
        rect: makeRect(pos.x - 100, pos.y - 100, pos.x + 100, pos.y + 100),
        direction: 'inout',
      }),
    );
  } else {
    executeCommand(
      new AddLabelCommand(cellName, {
        id: nextLayoutId('lbl'),
        layer: activeLayer,
        position: pos,
        text: clean,
      }),
    );
  }
}

export function tryStartStretchDrag(
  cell: Cell,
  selectedItems: readonly SelectionItem[],
  sx: number,
  sy: number,
  rawWorld: Point,
  snappedPoint: Point,
): DragState | null {
  const firstShapeSel = selectedItems.find((i) => i.kind === 'shape');
  const targetShape = firstShapeSel ? cell.shapes.find((s) => s.id === firstShapeSel.id) : null;
  if (!targetShape || targetShape.kind !== 'rect') return null;
  const r = targetShape.rect;
  const nearest = [
    { edge: 'left' as const, d: Math.abs(rawWorld.x - r.x1) },
    { edge: 'right' as const, d: Math.abs(rawWorld.x - r.x2) },
    { edge: 'bottom' as const, d: Math.abs(rawWorld.y - r.y1) },
    { edge: 'top' as const, d: Math.abs(rawWorld.y - r.y2) },
  ].sort((a, b) => a.d - b.d)[0];
  if (!nearest) return null;
  return {
    mode: 'stretch',
    startScreen: { x: sx, y: sy },
    startWorld: snappedPoint,
    lastWorld: snappedPoint,
    stretchEdge: nearest.edge,
    stretchShapeId: targetShape.id,
  };
}
