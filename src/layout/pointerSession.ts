import { AddInstanceCommand, IDENTITY_TRANSFORM, makeTransform, type Point } from '../core';
import { getStudioTheme } from '../data/themes';
import { sharedFlattenCache, useDesignStore } from '../store/designStore';
import { nextLayoutId } from './actions';
import {
  commitPolylineShape,
  computeDragPreview,
  finishDragInteraction,
  orthoSnapNextPoint,
  promptAndPlaceLabelOrPort,
  tryStartStretchDrag,
  type DragState,
} from './canvasPointerHandlers';
import { useLayoutStore } from './layoutStore';
import { collectSnapCandidates, hitTestCell, type SnapGuide } from './operations';
import { renderLayoutCanvas, type ActiveDrawPreview } from './renderer';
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

export function samplePointerCoords(
  canvas: HTMLCanvasElement | null,
  fallbackSize: ScreenSize,
  clientX: number,
  clientY: number,
  cameraOverride?: DbuCamera | null,
) {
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
    ? snapPoint(floatWorld, stepDbu, collectSnapCandidates(curCell, ds.library), 8, cam.zoom)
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

export function handleCanvasPointerDown(
  button: number,
  shiftKey: boolean,
  spaceDown: boolean,
  polyPoints: Point[],
  info: ReturnType<typeof samplePointerCoords>,
): PointerDownOutcome {
  const { sx, sy, cam, vp, rawWorld, floatWorld, snapped, ds, ls, curCell } = info;
  if (!curCell) return { drag: null, capture: false };

  if (button === 1 || spaceDown) {
    return {
      capture: true,
      drag: {
        mode: 'pan',
        startScreen: { x: sx, y: sy },
        startWorld: rawWorld,
        lastWorld: rawWorld,
        startViewport: vp,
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

  if (ls.activeTool === 'label') {
    promptAndPlaceLabelOrPort(curCell.name, ls.activeLayer, snapped.point, ds.executeCommand);
    return { drag: null, capture: false };
  }

  if (ls.activeTool === 'via') {
    placeViaAtPoint(snapped.point);
    return { drag: null, capture: false };
  }

  if (ls.activeTool === 'erase') {
    eraseAtPoint(floatWorld);
    return { drag: null, capture: false };
  }

  if (ls.activeTool === 'cut') {
    cutShapeAtPoint(floatWorld, snapped.point, shiftKey);
    return { drag: null, capture: false };
  }

  if (ls.activeTool === 'probe') {
    probeNetAtPoint(floatWorld);
    return { drag: null, capture: false };
  }

  if (ls.activeTool === 'polygon' || ls.activeTool === 'path') {
    const prev = polyPoints[polyPoints.length - 1];
    const nextPt = orthoSnapNextPoint(prev, snapped.point);
    const first = polyPoints[0];
    if (
      polyPoints.length >= 3 &&
      ls.activeTool === 'polygon' &&
      first &&
      Math.hypot(nextPt.x - first.x, nextPt.y - first.y) <=
        hitToleranceDbu(10, cam.zoom, ds.tech.gridDbu * 2)
    ) {
      commitPolylineShape(
        curCell.name,
        ls.activeTool,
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
      preview: {
        kind: ls.activeTool,
        points: nextList,
        layer: ls.activeLayer,
        pathWidthDbu: ls.pathWidthDbu,
      },
    };
  }

  if (ls.activeTool === 'rect' || ls.activeTool === 'ruler') {
    return {
      capture: true,
      drag: {
        mode: ls.activeTool,
        startScreen: { x: sx, y: sy },
        startWorld: snapped.point,
        lastWorld: snapped.point,
      },
    };
  }

  if (ls.activeTool === 'stretch') {
    const stretchDrag = tryStartStretchDrag(
      curCell,
      ls.selectedItems,
      sx,
      sy,
      floatWorld,
      snapped.point,
    );
    if (stretchDrag) return { drag: stretchDrag, capture: true };
  }

  const tolDbu = hitToleranceDbu(6, cam.zoom, 12);
  const hit = hitTestCell(curCell, ds.library, ds.tech, floatWorld, tolDbu);
  if (
    ls.activeTool === 'move' ||
    (ls.activeTool === 'select' && hit && ls.selectedItems.some((s) => s.id === hit.id))
  ) {
    if (!hit && ls.selectedItems.length === 0) return { drag: null, capture: false };
    if (hit && !ls.selectedItems.some((s) => s.id === hit.id)) ls.setSelectedItems([hit]);
    return {
      capture: true,
      drag: {
        mode: 'move',
        startScreen: { x: sx, y: sy },
        startWorld: snapped.point,
        lastWorld: snapped.point,
      },
    };
  }
  if (hit) {
    if (shiftKey) ls.toggleSelectedItem(hit);
    else ls.setSelectedItems([hit]);
    return { drag: null, capture: false };
  }
  if (!shiftKey) ls.setSelectedItems([]);
  return {
    capture: true,
    drag: {
      mode: 'rubberband',
      startScreen: { x: sx, y: sy },
      startWorld: rawWorld,
      lastWorld: rawWorld,
    },
  };
}

export function drawCanvasSnapshot(
  canvas: HTMLCanvasElement,
  cam: DbuCamera,
  size: ScreenSize,
  dpr: number,
  guides: readonly SnapGuide[],
  preview: ActiveDrawPreview | null,
): void {
  const ds = useDesignStore.getState();
  const ls = useLayoutStore.getState();
  const curCell = ds.library.cells[ds.activeCellName];
  if (!curCell) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const targetW = Math.max(1, Math.round(size.width * dpr));
  const targetH = Math.max(1, Math.round(size.height * dpr));
  if (canvas.width !== targetW) canvas.width = targetW;
  if (canvas.height !== targetH) canvas.height = targetH;
  const themeSpec = getStudioTheme(ds.studioTheme);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  renderLayoutCanvas(ctx, {
    cell: curCell,
    library: ds.library,
    tech: ds.tech,
    viewport: dbuCameraToViewport(cam, size),
    camera: cam,
    size,
    theme: ds.theme,
    canvasBg: themeSpec.canvasBg,
    gridMinor: themeSpec.gridMinor,
    gridMajor: themeSpec.gridMajor,
    showGrid: ls.showGrid,
    showNetNames: ls.showNetNames,
    showDrcMarkers: ls.showDrcMarkers,
    showPinLabels: ls.showPinLabels,
    coordUnit: ds.coordUnit,
    maxHierarchyDepth: ls.maxHierarchyDepth,
    selectedItems: ls.selectedItems,
    guides,
    rulers: ls.rulers,
    preview,
    cursorWorld: ls.cursorWorld,
    highlightedNetRects: ls.highlightedNetRects,
    drcMarkers: ls.drcMarkers,
  });
}

export function handleCanvasPointerMove(
  info: ReturnType<typeof samplePointerCoords>,
  polyPoints: Point[],
  drag: DragState | null,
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
  let polyPrev: ActiveDrawPreview | undefined;
  if ((ls.activeTool === 'polygon' || ls.activeTool === 'path') && prevPolyPt) {
    polyPrev = {
      kind: ls.activeTool,
      points: [...polyPoints, orthoSnapNextPoint(prevPolyPt, snapped.point)],
      layer: ls.activeLayer,
      pathWidthDbu: ls.pathWidthDbu,
    };
  }
  if (!drag) return polyPrev ? { preview: polyPrev } : {};
  if (drag.mode === 'pan' && drag.startViewport) {
    const startCam = viewportToDbuCamera(drag.startViewport, curSize);
    const nextCam: DbuCamera = {
      panX: startCam.panX + (sx - drag.startScreen.x),
      panY: startCam.panY + (sy - drag.startScreen.y),
      zoom: startCam.zoom,
    };
    return { nextCam };
  }
  const dragPrev = computeDragPreview(
    drag,
    sx,
    sy,
    snapped.point,
    vp,
    curSize,
    ls.activeLayer,
    ls.setViewport,
  );
  return { preview: dragPrev ?? polyPrev };
}

export function finishCanvasDrag(
  drag: DragState,
  info: ReturnType<typeof samplePointerCoords>,
): void {
  const { sx, sy, curSize, vp, snapped, ds, ls, curCell } = info;
  if (!curCell) return;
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
  info: ReturnType<typeof samplePointerCoords>,
  polyPoints: Point[],
  onCancelDraw: () => void,
): void {
  const { cam, floatWorld, ds, ls, curCell } = info;
  if (!curCell) return;
  if ((ls.activeTool === 'polygon' || ls.activeTool === 'path') && polyPoints.length >= 2) {
    commitPolylineShape(
      curCell.name,
      ls.activeTool,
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
