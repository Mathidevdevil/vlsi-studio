import {
  AddInstanceCommand,
  IDENTITY_TRANSFORM,
  makeTransform,
  type Point,
  type Shape,
} from '../core';
import { sharedFlattenCache, useDesignStore } from '../store/designStore';
import { nextLayoutId } from './actions';
import {
  commitPolylineShape,
  computeDragPreview,
  computeLayoutDragDelta,
  finishDragInteraction,
  orthoSnapNextPoint,
  promptAndPlaceLabelOrPort,
  tryStartResizeDrag,
  type DragState,
} from './canvasPointerHandlers';
import { useLayoutStore, type LayoutTool } from './layoutStore';
import { collectSnapCandidates, hitTestCell, type SnapGuide } from './operations';
import type { ActiveDrawPreview } from './renderer';
import { cutShapeAtPoint, eraseAtPoint, placeViaAtPoint, probeNetAtPoint } from './toolActions';
import {
  dbuCameraToViewport,
  hitToleranceDbu,
  screenToWorldCam,
  snapPoint,
  viewportToDbuCamera,
  type DbuCamera,
  type ScreenSize,
} from './viewport';

export interface SampledPointer {
  readonly sx: number;
  readonly sy: number;
  readonly curSize: ScreenSize;
  readonly cam: DbuCamera;
  readonly vp: ReturnType<typeof dbuCameraToViewport>;
  readonly rawWorld: Point;
  readonly floatWorld: Point;
  readonly snapped: ReturnType<typeof snapPoint>;
  readonly ds: ReturnType<typeof useDesignStore.getState>;
  readonly ls: ReturnType<typeof useLayoutStore.getState>;
  readonly curCell:
    ReturnType<typeof useDesignStore.getState>['library']['cells'][string] | undefined;
}

export function screenToWorldPoint(
  canvas: HTMLCanvasElement | null,
  fallbackSize: ScreenSize,
  clientX: number,
  clientY: number,
  cameraOverride: DbuCamera | null,
  excludeShapeIds?: ReadonlySet<string>,
): SampledPointer {
  const ls = useLayoutStore.getState();
  const ds = useDesignStore.getState();
  const curCell = ds.library.cells[ds.activeCellName];
  const rect = canvas?.getBoundingClientRect();
  const sx = rect ? clientX - rect.left : clientX;
  const sy = rect ? clientY - rect.top : clientY;
  const curSize: ScreenSize = rect
    ? { width: Math.max(1, rect.width), height: Math.max(1, rect.height) }
    : fallbackSize;
  const cam = cameraOverride ?? viewportToDbuCamera(ls.viewport, curSize);
  const vp = dbuCameraToViewport(cam, curSize);
  const worldFloat = screenToWorldCam(cam, sx, sy);
  const rawWorld: Point = { x: worldFloat.x, y: worldFloat.y };
  const floatWorld: Point = { x: worldFloat.rawX, y: worldFloat.rawY };
  const stepDbu = Math.max(5, Math.round(ls.snapStepLambda * ds.tech.lambdaNm));
  const snapped = curCell
    ? snapPoint(
        floatWorld,
        stepDbu,
        collectSnapCandidates(curCell, ds.library, excludeShapeIds),
        8,
        cam.zoom,
      )
    : { point: rawWorld, guides: [] as SnapGuide[], snapKind: 'grid' as const };

  ls.setCursorWorld(snapped.point);
  if (ls.showInputDebug) {
    ls.setInputDebugInfo({
      rawClientX: Math.round(clientX),
      rawClientY: Math.round(clientY),
      canvasX: Math.round(sx * 10) / 10,
      canvasY: Math.round(sy * 10) / 10,
      worldX: rawWorld.x,
      worldY: rawWorld.y,
      snappedX: snapped.point.x,
      snappedY: snapped.point.y,
      snapKind: snapped.snapKind,
      zoomScale: cam.zoom,
      dpr: window.devicePixelRatio || 1,
    });
  }
  return { sx, sy, curSize, cam, vp, rawWorld, floatWorld, snapped, ds, ls, curCell };
}

export interface PointerDownOutcome {
  readonly drag: DragState | null;
  readonly capture: boolean;
  readonly nextPolyPoints?: Point[];
  readonly preview?: ActiveDrawPreview | null;
  readonly cancelDraw?: boolean;
}

function buildMoveDrag(
  activeSel: readonly { readonly kind: string; readonly id: string }[],
  cellShapes: readonly Shape[],
  info: SampledPointer,
): PointerDownOutcome {
  const { sx, sy, cam, floatWorld, ds, ls, curCell } = info;
  if (!curCell) return { drag: null, capture: false };
  const shapeIds = new Set(activeSel.filter((i) => i.kind === 'shape').map((i) => i.id));
  const instIds = new Set(activeSel.filter((i) => i.kind === 'instance').map((i) => i.id));
  const stepDbu = Math.max(5, Math.round(ls.snapStepLambda * ds.tech.lambdaNm));
  const moveStart = snapPoint(
    floatWorld,
    stepDbu,
    collectSnapCandidates(curCell, ds.library, shapeIds),
    8,
    cam.zoom,
  ).point;
  return {
    capture: true,
    drag: {
      mode: 'moving',
      startScreen: { x: sx, y: sy },
      startWorld: moveStart,
      lastWorld: moveStart,
      initialShapes: cellShapes.filter((s) => shapeIds.has(s.id)),
      initialInstances: curCell.instances.filter((i) => instIds.has(i.id)),
    },
  };
}

export function handleCanvasPointerDown(
  button: number,
  shiftKey: boolean,
  spaceDown: boolean,
  polyPoints: Point[],
  activeTool: LayoutTool,
  cellShapes: readonly Shape[],
  info: SampledPointer,
): PointerDownOutcome {
  const { sx, sy, cam, floatWorld, snapped, ds, ls, curCell } = info;
  if (!curCell) return { drag: null, capture: false };

  if (button === 1 || (button === 0 && spaceDown)) {
    return {
      capture: true,
      drag: {
        mode: 'panning',
        startScreen: { x: sx, y: sy },
        startWorld: snapped.point,
        lastWorld: snapped.point,
        startCamera: cam,
      },
    };
  }
  if (button !== 0) return { drag: null, capture: false };

  if (ls.placingCellName) {
    ds.executeCommand(
      new AddInstanceCommand(curCell.name, {
        id: nextLayoutId('u'),
        cellName: ls.placingCellName,
        transform: makeTransform(
          snapped.point.x,
          snapped.point.y,
          IDENTITY_TRANSFORM.rotation,
          false,
        ),
      }),
    );
    ls.setPlacingCellName(null);
    return { drag: null, capture: false, preview: null };
  }

  if (activeTool === 'label') {
    promptAndPlaceLabelOrPort(curCell.name, ls.activeLayer, snapped.point, ds.executeCommand);
    return { drag: null, capture: false };
  }
  if (activeTool === 'via') {
    placeViaAtPoint(snapped.point);
    return { drag: null, capture: false };
  }
  if (activeTool === 'erase') {
    eraseAtPoint(floatWorld);
    return { drag: null, capture: false };
  }
  if (activeTool === 'cut') {
    cutShapeAtPoint(floatWorld, snapped.point, shiftKey);
    return { drag: null, capture: false };
  }
  if (activeTool === 'probe') {
    probeNetAtPoint(floatWorld);
    return { drag: null, capture: false };
  }

  if (activeTool === 'polygon') {
    const prev = polyPoints[polyPoints.length - 1];
    const nextPt = orthoSnapNextPoint(prev, snapped.point);
    const first = polyPoints[0];
    if (
      polyPoints.length >= 3 &&
      first &&
      Math.hypot(nextPt.x - first.x, nextPt.y - first.y) <=
        hitToleranceDbu(10, cam.zoom, ds.tech.gridDbu * 2)
    ) {
      commitPolylineShape(
        curCell.name,
        'polygon',
        ls.activeLayer,
        ls.pathWidthDbu,
        polyPoints,
        ds.executeCommand,
        ds.beginTransaction,
        ds.commitTransaction,
      );
      return { drag: null, capture: false, cancelDraw: true };
    }
    const nextList = [...polyPoints, nextPt];
    return {
      drag: null,
      capture: false,
      nextPolyPoints: nextList,
      preview: { kind: 'polygon', points: nextList, layer: ls.activeLayer },
    };
  }

  if (activeTool === 'rect' || activeTool === 'path' || activeTool === 'ruler') {
    return {
      capture: true,
      drag: {
        mode: 'drawing',
        drawTool: activeTool,
        startScreen: { x: sx, y: sy },
        startWorld: snapped.point,
        lastWorld: snapped.point,
      },
    };
  }

  // Hit-test resize handles FIRST before body selection
  if (activeTool === 'select' || activeTool === 'stretch') {
    const resizeDrag = tryStartResizeDrag(
      cellShapes,
      ls.selectedItems,
      sx,
      sy,
      floatWorld,
      snapped.point,
      cam.zoom,
      activeTool === 'select',
    );
    if (resizeDrag) return { drag: resizeDrag, capture: true };
  }

  const tolDbu = hitToleranceDbu(6, cam.zoom, 12);
  const hit = hitTestCell(curCell, ds.library, ds.tech, floatWorld, tolDbu);

  if (hit) {
    if (shiftKey && activeTool === 'select') {
      ls.toggleSelectedItem(hit);
      return { drag: null, capture: false };
    }
    const activeSel = ls.selectedItems.some((s) => s.id === hit.id) ? ls.selectedItems : [hit];
    if (activeSel !== ls.selectedItems) ls.setSelectedItems(activeSel);
    return buildMoveDrag(activeSel, cellShapes, info);
  }

  if (activeTool === 'move' && ls.selectedItems.length > 0) {
    return buildMoveDrag(ls.selectedItems, cellShapes, info);
  }

  if (!shiftKey) ls.setSelectedItems([]);
  return {
    capture: true,
    drag: {
      mode: 'marquee',
      startScreen: { x: sx, y: sy },
      startWorld: snapped.point,
      lastWorld: snapped.point,
    },
  };
}

export function handleCanvasPointerMove(
  info: SampledPointer,
  polyPoints: Point[],
  drag: DragState,
): { nextCam?: DbuCamera; preview?: ActiveDrawPreview } {
  const { sx, sy, curSize, vp, snapped, ls, curCell } = info;
  if (!curCell) return {};
  if (ls.placingCellName) {
    return {
      preview: {
        kind: 'ghostInstance',
        ghostCellName: ls.placingCellName,
        ghostTransform: makeTransform(snapped.point.x, snapped.point.y, 0, false),
      },
    };
  }
  const prevPolyPt = polyPoints[polyPoints.length - 1];
  ls.setDragDelta(computeLayoutDragDelta(drag, snapped.point, polyPoints));
  if (ls.activeTool === 'polygon' && prevPolyPt) {
    return {
      preview: {
        kind: 'polygon',
        points: [...polyPoints, orthoSnapNextPoint(prevPolyPt, snapped.point)],
        layer: ls.activeLayer,
      },
    };
  }
  if (drag.mode === 'idle') return {};
  if (drag.mode === 'panning' && drag.startCamera) {
    return {
      nextCam: {
        panX: drag.startCamera.panX + (sx - drag.startScreen.x),
        panY: drag.startCamera.panY + (sy - drag.startScreen.y),
        zoom: drag.startCamera.zoom,
      },
    };
  }
  const dragPrev = computeDragPreview(
    drag,
    sx,
    sy,
    snapped.point,
    vp,
    curSize,
    ls.activeLayer,
    ls.pathWidthDbu,
  );
  return dragPrev ? { preview: dragPrev } : {};
}

export function finishCanvasDrag(drag: DragState, info: SampledPointer): void {
  const { sx, sy, curSize, vp, snapped, ds, ls, curCell } = info;
  ls.setDragDelta(null);
  if (!curCell || drag.mode === 'idle' || drag.mode === 'panning') return;
  finishDragInteraction({
    drag,
    cell: curCell,
    library: ds.library,
    tech: ds.tech,
    sx,
    sy,
    viewport: vp,
    size: curSize,
    activeLayer: ls.activeLayer,
    pathWidthDbu: ls.pathWidthDbu,
    selectedItems: ls.selectedItems,
    snappedPoint: snapped.point,
    executeCommand: ds.executeCommand,
    beginTransaction: ds.beginTransaction,
    commitTransaction: ds.commitTransaction,
    setSelectedItems: ls.setSelectedItems,
    addRuler: ls.addRuler,
  });
}

export function handleCanvasDoubleClick(
  info: SampledPointer,
  polyPoints: Point[],
  onCancelDraw: () => void,
): void {
  const { cam, floatWorld, ds, ls, curCell } = info;
  if (!curCell) return;
  if (ls.activeTool === 'polygon' && polyPoints.length >= 2) {
    commitPolylineShape(
      curCell.name,
      'polygon',
      ls.activeLayer,
      ls.pathWidthDbu,
      polyPoints,
      ds.executeCommand,
      ds.beginTransaction,
      ds.commitTransaction,
    );
    onCancelDraw();
    return;
  }
  const tolDbu = hitToleranceDbu(6, cam.zoom, 12);
  const hit = hitTestCell(curCell, ds.library, ds.tech, floatWorld, tolDbu);
  if (hit && hit.kind === 'instance') {
    const inst = curCell.instances.find((i) => i.id === hit.id);
    if (inst && ds.library.cells[inst.cellName]) {
      ls.pushHierarchy({ cellName: curCell.name, instanceId: inst.id });
      ds.setActiveCell(inst.cellName);
    }
  }
}

export { sharedFlattenCache };
