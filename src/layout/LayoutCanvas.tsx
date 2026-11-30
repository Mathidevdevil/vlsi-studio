import { useCallback, useEffect, useRef, useState } from 'react';
import { AddInstanceCommand, IDENTITY_TRANSFORM, makeTransform, type Point } from '../core';
import { getCellBoundingBox } from '../core/flatten';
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
import { hitTestCell, snapPointWithGuides, type SnapGuide } from './operations';
import { renderLayoutCanvas, type ActiveDrawPreview } from './renderer';
import { useLayoutShortcuts } from './useLayoutShortcuts';
import { fitBoundsViewport, screenToWorld, zoomAtScreenPoint, type ScreenSize } from './viewport';

export function LayoutCanvas() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<ScreenSize>({ width: 800, height: 500 });
  const [spaceDown, setSpaceDown] = useState(false);
  const [polyPoints, setPolyPoints] = useState<Point[]>([]);
  const [guides, setGuides] = useState<readonly SnapGuide[]>([]);
  const [preview, setPreview] = useState<ActiveDrawPreview | null>(null);
  const dragRef = useRef<DragState | null>(null);

  const library = useDesignStore((s) => s.library);
  const tech = useDesignStore((s) => s.tech);
  const activeCellName = useDesignStore((s) => s.activeCellName);
  const theme = useDesignStore((s) => s.theme);
  const coordUnit = useDesignStore((s) => s.coordUnit);
  const executeCommand = useDesignStore((s) => s.executeCommand);
  const beginTransaction = useDesignStore((s) => s.beginTransaction);
  const commitTransaction = useDesignStore((s) => s.commitTransaction);
  const setActiveCell = useDesignStore((s) => s.setActiveCell);

  const activeTool = useLayoutStore((s) => s.activeTool);
  const activeLayer = useLayoutStore((s) => s.activeLayer);
  const pathWidthDbu = useLayoutStore((s) => s.pathWidthDbu);
  const viewport = useLayoutStore((s) => s.viewport);
  const maxHierarchyDepth = useLayoutStore((s) => s.maxHierarchyDepth);
  const selectedItems = useLayoutStore((s) => s.selectedItems);
  const rulers = useLayoutStore((s) => s.rulers);
  const placingCellName = useLayoutStore((s) => s.placingCellName);
  const drcMarkers = useLayoutStore((s) => s.drcMarkers);
  const highlightedNetRects = useLayoutStore((s) => s.highlightedNetRects);

  const setViewport = useLayoutStore((s) => s.setViewport);
  const setCursorWorld = useLayoutStore((s) => s.setCursorWorld);
  const setSelectedItems = useLayoutStore((s) => s.setSelectedItems);
  const toggleSelectedItem = useLayoutStore((s) => s.toggleSelectedItem);
  const pushHierarchy = useLayoutStore((s) => s.pushHierarchy);
  const addRuler = useLayoutStore((s) => s.addRuler);
  const setPlacingCellName = useLayoutStore((s) => s.setPlacingCellName);

  const cell = library.cells[activeCellName];

  const handleFitView = useCallback(() => {
    if (!cell) return;
    const bbox = getCellBoundingBox(library, cell.name, sharedFlattenCache);
    setViewport(fitBoundsViewport(bbox, size));
  }, [cell, library, size, setViewport]);

  const handleCancelDraw = useCallback(() => {
    setPolyPoints([]);
    setPreview(null);
    setGuides([]);
  }, []);

  useLayoutShortcuts({
    onFitView: handleFitView,
    onSpaceChange: setSpaceDown,
    onCancelDraw: handleCancelDraw,
  });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      setSize({
        width: Math.max(200, Math.floor(entry.contentRect.width)),
        height: Math.max(200, Math.floor(entry.contentRect.height)),
      });
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !cell) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(size.width * dpr);
    canvas.height = Math.floor(size.height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const raf = requestAnimationFrame(() => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderLayoutCanvas(ctx, {
        cell,
        library,
        tech,
        viewport,
        size,
        theme,
        coordUnit,
        maxHierarchyDepth,
        selectedItems,
        guides,
        rulers,
        preview,
        highlightedNetRects,
        drcMarkers,
      });
    });
    return () => {
      cancelAnimationFrame(raf);
    };
  }, [
    cell,
    library,
    tech,
    viewport,
    size,
    theme,
    coordUnit,
    maxHierarchyDepth,
    selectedItems,
    guides,
    rulers,
    preview,
    highlightedNetRects,
    drcMarkers,
  ]);

  const getLocalCoords = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { sx: e.clientX - rect.left, sy: e.clientY - rect.top };
  };

  const snapCurrent = (raw: Point) => {
    if (!cell) return { point: raw, guides: [] as SnapGuide[] };
    const tolDbu = Math.max(tech.gridDbu, Math.round(8 / viewport.scale));
    return snapPointWithGuides(raw, cell, library, tech.gridDbu, tolDbu);
  };

  const onMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!cell) return;
    const { sx, sy } = getLocalCoords(e);
    const rawWorld = screenToWorld(viewport, size, sx, sy);
    const snapped = snapCurrent(rawWorld);

    if (e.button === 1 || spaceDown) {
      dragRef.current = {
        mode: 'pan',
        startScreen: { x: sx, y: sy },
        startWorld: rawWorld,
        lastWorld: rawWorld,
        startViewport: viewport,
      };
      return;
    }
    if (e.button !== 0) return;

    if (placingCellName) {
      executeCommand(
        new AddInstanceCommand(cell.name, {
          id: nextLayoutId('u'),
          cellName: placingCellName,
          transform: makeTransform(
            snapped.point.x,
            snapped.point.y,
            IDENTITY_TRANSFORM.rotation,
            false,
          ),
        }),
      );
      setPlacingCellName(null);
      setPreview(null);
      return;
    }

    if (activeTool === 'label') {
      promptAndPlaceLabelOrPort(cell.name, activeLayer, snapped.point, executeCommand);
      return;
    }

    if (activeTool === 'polygon' || activeTool === 'path') {
      const prev = polyPoints[polyPoints.length - 1];
      const nextPt = orthoSnapNextPoint(prev, snapped.point);
      const first = polyPoints[0];
      if (
        polyPoints.length >= 3 &&
        activeTool === 'polygon' &&
        first &&
        Math.hypot(nextPt.x - first.x, nextPt.y - first.y) <= Math.max(tech.gridDbu * 2, 60)
      ) {
        commitPolylineShape(
          cell.name,
          activeTool,
          activeLayer,
          pathWidthDbu,
          polyPoints,
          executeCommand,
          beginTransaction,
          commitTransaction,
        );
        handleCancelDraw();
        return;
      }
      const nextList = [...polyPoints, nextPt];
      setPolyPoints(nextList);
      setPreview({ kind: activeTool, points: nextList, layer: activeLayer, pathWidthDbu });
      return;
    }

    if (activeTool === 'rect' || activeTool === 'ruler') {
      dragRef.current = {
        mode: activeTool,
        startScreen: { x: sx, y: sy },
        startWorld: snapped.point,
        lastWorld: snapped.point,
      };
      return;
    }

    if (activeTool === 'stretch') {
      const stretchDrag = tryStartStretchDrag(cell, selectedItems, sx, sy, rawWorld, snapped.point);
      if (stretchDrag) {
        dragRef.current = stretchDrag;
        return;
      }
    }

    const hit = hitTestCell(
      cell,
      library,
      tech,
      rawWorld,
      Math.max(20, Math.round(6 / viewport.scale)),
    );
    if (
      activeTool === 'move' ||
      (activeTool === 'select' && hit && selectedItems.some((s) => s.id === hit.id))
    ) {
      if (!hit && selectedItems.length === 0) return;
      if (hit && !selectedItems.some((s) => s.id === hit.id)) setSelectedItems([hit]);
      dragRef.current = {
        mode: 'move',
        startScreen: { x: sx, y: sy },
        startWorld: snapped.point,
        lastWorld: snapped.point,
      };
      return;
    }
    if (hit) {
      if (e.shiftKey) toggleSelectedItem(hit);
      else setSelectedItems([hit]);
      return;
    }
    if (!e.shiftKey) setSelectedItems([]);
    dragRef.current = {
      mode: 'rubberband',
      startScreen: { x: sx, y: sy },
      startWorld: rawWorld,
      lastWorld: rawWorld,
    };
  };

  const onMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!cell) return;
    const { sx, sy } = getLocalCoords(e);
    const snapped = snapCurrent(screenToWorld(viewport, size, sx, sy));
    setCursorWorld(snapped.point);
    setGuides(snapped.guides);

    if (placingCellName) {
      setPreview({
        kind: 'ghostInstance',
        ghostCellName: placingCellName,
        ghostTransform: makeTransform(snapped.point.x, snapped.point.y, 0, false),
      });
      return;
    }
    const prevPolyPt = polyPoints[polyPoints.length - 1];
    if ((activeTool === 'polygon' || activeTool === 'path') && prevPolyPt) {
      setPreview({
        kind: activeTool,
        points: [...polyPoints, orthoSnapNextPoint(prevPolyPt, snapped.point)],
        layer: activeLayer,
        pathWidthDbu,
      });
    }
    const drag = dragRef.current;
    if (!drag) return;
    const nextPreview = computeDragPreview(
      drag,
      sx,
      sy,
      snapped.point,
      viewport,
      size,
      activeLayer,
      setViewport,
    );
    if (nextPreview) setPreview(nextPreview);
  };

  const onMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || !cell) return;
    const { sx, sy } = getLocalCoords(e);
    const snapped = snapCurrent(screenToWorld(viewport, size, sx, sy));
    finishDragInteraction({
      drag,
      cell,
      library,
      tech,
      sx,
      sy,
      viewport,
      size,
      activeLayer,
      selectedItems,
      snappedPoint: snapped.point,
      executeCommand,
      beginTransaction,
      commitTransaction,
      setSelectedItems,
      addRuler,
    });
    setPreview(null);
  };

  const onDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!cell) return;
    if ((activeTool === 'polygon' || activeTool === 'path') && polyPoints.length >= 2) {
      commitPolylineShape(
        cell.name,
        activeTool,
        activeLayer,
        pathWidthDbu,
        polyPoints,
        executeCommand,
        beginTransaction,
        commitTransaction,
      );
      handleCancelDraw();
      return;
    }
    const { sx, sy } = getLocalCoords(e);
    const hit = hitTestCell(cell, library, tech, screenToWorld(viewport, size, sx, sy), 40);
    if (hit && hit.kind === 'instance') {
      const inst = cell.instances.find((i) => i.id === hit.id);
      if (inst && library.cells[inst.cellName]) {
        pushHierarchy({ cellName: cell.name, instanceId: inst.id });
        setActiveCell(inst.cellName);
      }
    }
  };

  const onWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const { sx, sy } = getLocalCoords(e);
    setViewport(zoomAtScreenPoint(viewport, size, sx, sy, e.deltaY < 0 ? 1.15 : 1 / 1.15));
  };

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden select-none">
      <canvas
        ref={canvasRef}
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={onMouseUp}
        onDoubleClick={onDoubleClick}
        onWheel={onWheel}
        className={`block h-full w-full ${
          spaceDown
            ? 'cursor-grab'
            : activeTool === 'select'
              ? 'cursor-default'
              : 'cursor-crosshair'
        }`}
      />
    </div>
  );
}
