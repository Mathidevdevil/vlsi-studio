import {
  AddLabelCommand,
  AddPortCommand,
  AddShapeCommand,
  UpdateInstanceTransformCommand,
  UpdateShapeCommand,
  composeTransforms,
  makeRect,
  makeTransform,
  shapeBoundingBox,
  transformShape,
  type Cell,
  type Command,
  type Instance,
  type LayerId,
  type Library,
  type Point,
  type Shape,
  type TechFile,
} from '../core';
import { nextLayoutId } from './actions';
import type { LayoutTool } from './layoutStore';
import {
  computeResizedRect,
  hitTestResizeHandle,
  pathToRects,
  polygonFromOrthogonalPoints,
  selectByBox,
  type ResizeHandle,
  type SelectionItem,
} from './operations';
import type { ActiveDrawPreview } from './renderer';
import { screenToWorldRect, type DbuCamera, type ScreenSize, type Viewport } from './viewport';

export type InteractionMode = 'idle' | 'panning' | 'drawing' | 'moving' | 'resizing' | 'marquee';

export interface DragState {
  mode: InteractionMode;
  drawTool?: 'rect' | 'path' | 'ruler';
  startScreen: { x: number; y: number };
  startWorld: Point;
  lastWorld: Point;
  startCamera?: DbuCamera;
  initialShapes?: ReadonlyArray<Shape>;
  initialInstances?: ReadonlyArray<Instance>;
  resizeHandle?: ResizeHandle;
  resizeShape?: Extract<Shape, { kind: 'rect' }>;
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
      beginTransaction('Draw wire');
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

export function computeLayoutDragDelta(
  drag: DragState,
  snappedPoint: Point,
  polyPoints: readonly Point[],
): Point | null {
  const prevPolyPt = polyPoints[polyPoints.length - 1];
  if (polyPoints.length > 0 && prevPolyPt) {
    const nextPt = orthoSnapNextPoint(prevPolyPt, snappedPoint);
    return { x: nextPt.x - prevPolyPt.x, y: nextPt.y - prevPolyPt.y };
  }
  if (drag.mode === 'idle' || drag.mode === 'panning') return null;
  if (drag.mode === 'drawing' && drag.drawTool === 'path') {
    const endPt = orthoSnapNextPoint(drag.startWorld, snappedPoint);
    return { x: endPt.x - drag.startWorld.x, y: endPt.y - drag.startWorld.y };
  }
  return { x: snappedPoint.x - drag.startWorld.x, y: snappedPoint.y - drag.startWorld.y };
}

export function computeDragPreview(
  drag: DragState,
  sx: number,
  sy: number,
  snappedPoint: Point,
  viewport: Viewport,
  size: ScreenSize,
  activeLayer: LayerId,
  pathWidthDbu: number,
): ActiveDrawPreview | null {
  drag.lastWorld = snappedPoint;
  if (drag.mode === 'drawing') {
    if (drag.drawTool === 'rect') {
      return {
        kind: 'rect',
        layer: activeLayer,
        rect: makeRect(drag.startWorld.x, drag.startWorld.y, snappedPoint.x, snappedPoint.y),
      };
    }
    if (drag.drawTool === 'path') {
      const endPt = orthoSnapNextPoint(drag.startWorld, snappedPoint);
      return {
        kind: 'path',
        layer: activeLayer,
        points: [drag.startWorld, endPt],
        pathWidthDbu,
      };
    }
    if (drag.drawTool === 'ruler') {
      return { kind: 'ruler', points: [drag.startWorld, snappedPoint] };
    }
  }
  if (drag.mode === 'marquee') {
    return {
      kind: 'rubberband',
      rect: screenToWorldRect(viewport, size, drag.startScreen.x, drag.startScreen.y, sx, sy),
      crossingMode: sx < drag.startScreen.x,
    };
  }
  if (drag.mode === 'moving' && drag.initialShapes) {
    const dx = snappedPoint.x - drag.startWorld.x;
    const dy = snappedPoint.y - drag.startWorld.y;
    const t = makeTransform(dx, dy, 0, false);
    return {
      kind: 'move',
      ghostRects: drag.initialShapes.map((s) => shapeBoundingBox(transformShape(s, t))),
    };
  }
  if (drag.mode === 'resizing' && drag.resizeShape && drag.resizeHandle) {
    const nextRect = computeResizedRect(drag.resizeShape.rect, drag.resizeHandle, snappedPoint);
    return {
      kind: 'rect',
      layer: drag.resizeShape.layer,
      rect: nextRect,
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
  pathWidthDbu: number;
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
  if (drag.mode === 'drawing') {
    if (drag.drawTool === 'rect') {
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
    } else if (drag.drawTool === 'path') {
      const endPt = orthoSnapNextPoint(drag.startWorld, snappedPoint);
      if (endPt.x !== drag.startWorld.x || endPt.y !== drag.startWorld.y) {
        commitPolylineShape(
          cell.name,
          'path',
          ctx.activeLayer,
          ctx.pathWidthDbu,
          [drag.startWorld, endPt],
          ctx.executeCommand,
          ctx.beginTransaction,
          ctx.commitTransaction,
        );
      }
    } else if (drag.drawTool === 'ruler') {
      if (drag.startWorld.x !== snappedPoint.x || drag.startWorld.y !== snappedPoint.y) {
        ctx.addRuler(drag.startWorld, snappedPoint);
      }
    }
    return;
  }

  if (drag.mode === 'marquee') {
    const box = screenToWorldRect(viewport, size, drag.startScreen.x, drag.startScreen.y, sx, sy);
    const mode = sx < drag.startScreen.x ? 'crossing' : 'window';
    ctx.setSelectedItems(selectByBox(cell, library, tech, box, mode));
    return;
  }

  if (drag.mode === 'moving') {
    const dx = snappedPoint.x - drag.startWorld.x;
    const dy = snappedPoint.y - drag.startWorld.y;
    if (dx !== 0 || dy !== 0) {
      const t = makeTransform(dx, dy, 0, false);
      const initShapes = drag.initialShapes ?? [];
      const initInsts = drag.initialInstances ?? [];
      ctx.beginTransaction('Move');
      for (const s of initShapes) {
        ctx.executeCommand(new UpdateShapeCommand(cell.name, s.id, transformShape(s, t), 'Move'));
      }
      for (const inst of initInsts) {
        ctx.executeCommand(
          new UpdateInstanceTransformCommand(
            cell.name,
            inst.id,
            composeTransforms(t, inst.transform),
            'Move instance',
          ),
        );
      }
      ctx.commitTransaction();
    }
    return;
  }

  if (drag.mode === 'resizing' && drag.resizeShape && drag.resizeHandle) {
    const nextRect = computeResizedRect(drag.resizeShape.rect, drag.resizeHandle, snappedPoint);
    const prev = makeRect(
      drag.resizeShape.rect.x1,
      drag.resizeShape.rect.y1,
      drag.resizeShape.rect.x2,
      drag.resizeShape.rect.y2,
    );
    if (
      nextRect.x2 - nextRect.x1 > 0 &&
      nextRect.y2 - nextRect.y1 > 0 &&
      (nextRect.x1 !== prev.x1 ||
        nextRect.y1 !== prev.y1 ||
        nextRect.x2 !== prev.x2 ||
        nextRect.y2 !== prev.y2)
    ) {
      ctx.executeCommand(
        new UpdateShapeCommand(
          cell.name,
          drag.resizeShape.id,
          { ...drag.resizeShape, rect: nextRect },
          'Resize shape',
        ),
      );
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

export function tryStartResizeDrag(
  cellShapes: readonly Shape[],
  selectedItems: readonly SelectionItem[],
  sx: number,
  sy: number,
  rawWorld: Point,
  snappedPoint: Point,
  zoom: number,
  requireHandleHit: boolean,
): DragState | null {
  if (selectedItems.length !== 1) return null;
  const firstShapeSel = selectedItems[0];
  if (firstShapeSel?.kind !== 'shape') return null;
  const targetShape = cellShapes.find((s) => s.id === firstShapeSel.id);
  if (!targetShape || targetShape.kind !== 'rect') return null;
  const tolDbu = Math.max(20, Math.round(9 / Math.max(zoom, 0.0005)));
  const handle = hitTestResizeHandle(targetShape.rect, rawWorld, requireHandleHit ? tolDbu : 1e9);
  if (!handle) return null;
  return {
    mode: 'resizing',
    startScreen: { x: sx, y: sy },
    startWorld: snappedPoint,
    lastWorld: snappedPoint,
    resizeHandle: handle,
    resizeShape: targetShape,
  };
}
