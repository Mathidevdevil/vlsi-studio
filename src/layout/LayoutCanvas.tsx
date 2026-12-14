import { useCallback, useEffect, useRef, useState } from 'react';
import type { Point } from '../core';
import { getCellBoundingBox } from '../core/flatten';
import { useDesignStore } from '../store/designStore';
import type { DragState } from './canvasPointerHandlers';
import { InputDebugOverlay } from './InputDebugOverlay';
import { useLayoutStore } from './layoutStore';
import type { SnapGuide } from './operations';
import {
  drawCanvasSnapshot,
  finishCanvasDrag,
  handleCanvasDoubleClick,
  handleCanvasPointerDown,
  handleCanvasPointerMove,
  samplePointerCoords,
  sharedFlattenCache,
} from './pointerSession';
import type { ActiveDrawPreview } from './renderer';
import { useLayoutShortcuts } from './useLayoutShortcuts';
import {
  dbuCameraToViewport,
  fitToBBox,
  viewportToDbuCamera,
  wheelZoomFactor,
  zoomDbuCameraAt,
  type DbuCamera,
  type ScreenSize,
} from './viewport';

export function LayoutCanvas() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sizeRef = useRef<ScreenSize>({ width: 800, height: 500 });
  const dprRef = useRef<number>(window.devicePixelRatio || 1);
  const cameraRef = useRef<DbuCamera>(
    viewportToDbuCamera(useLayoutStore.getState().viewport, sizeRef.current),
  );
  const rafRef = useRef<number>(0);
  const [size, setSize] = useState<ScreenSize>(sizeRef.current);
  const [dpr, setDpr] = useState<number>(() => window.devicePixelRatio || 1);
  const [spaceDown, setSpaceDown] = useState(false);
  const spaceDownRef = useRef(false);
  const [, setPolyPoints] = useState<Point[]>([]);
  const polyPointsRef = useRef<Point[]>([]);
  const [guides, setGuides] = useState<readonly SnapGuide[]>([]);
  const guidesRef = useRef<readonly SnapGuide[]>([]);
  const [preview, setPreview] = useState<ActiveDrawPreview | null>(null);
  const previewRef = useRef<ActiveDrawPreview | null>(null);
  const dragRef = useRef<DragState | null>(null);

  const library = useDesignStore((s) => s.library);
  const tech = useDesignStore((s) => s.tech);
  const activeCellName = useDesignStore((s) => s.activeCellName);
  const theme = useDesignStore((s) => s.theme);
  const studioTheme = useDesignStore((s) => s.studioTheme);
  const coordUnit = useDesignStore((s) => s.coordUnit);

  const activeTool = useLayoutStore((s) => s.activeTool);
  const viewport = useLayoutStore((s) => s.viewport);
  const maxHierarchyDepth = useLayoutStore((s) => s.maxHierarchyDepth);
  const showGrid = useLayoutStore((s) => s.showGrid);
  const showNetNames = useLayoutStore((s) => s.showNetNames);
  const showDrcMarkers = useLayoutStore((s) => s.showDrcMarkers);
  const showPinLabels = useLayoutStore((s) => s.showPinLabels);
  const selectedItems = useLayoutStore((s) => s.selectedItems);
  const rulers = useLayoutStore((s) => s.rulers);
  const drcMarkers = useLayoutStore((s) => s.drcMarkers);
  const highlightedNetRects = useLayoutStore((s) => s.highlightedNetRects);
  const cursorWorld = useLayoutStore((s) => s.cursorWorld);

  const cell = library.cells[activeCellName];

  const handleSpaceChange = useCallback((down: boolean) => {
    spaceDownRef.current = down;
    setSpaceDown(down);
  }, []);

  const handleFitView = useCallback(() => {
    const ds = useDesignStore.getState();
    const curCell = ds.library.cells[ds.activeCellName];
    if (!curCell) return;
    const bbox = getCellBoundingBox(ds.library, curCell.name, sharedFlattenCache);
    const nextVp = fitToBBox(bbox, sizeRef.current);
    cameraRef.current = viewportToDbuCamera(nextVp, sizeRef.current);
    useLayoutStore.getState().setViewport(nextVp);
  }, []);

  const handleCancelDraw = useCallback(() => {
    polyPointsRef.current = [];
    dragRef.current = null;
    guidesRef.current = [];
    previewRef.current = null;
    setPolyPoints([]);
    setPreview(null);
    setGuides([]);
  }, []);

  const scheduleDraw = useCallback(() => {
    if (rafRef.current) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      const canvas = canvasRef.current;
      if (!canvas) return;
      drawCanvasSnapshot(
        canvas,
        cameraRef.current,
        sizeRef.current,
        dprRef.current,
        guidesRef.current,
        previewRef.current,
      );
    });
  }, []);

  useLayoutShortcuts({
    onFitView: handleFitView,
    onSpaceChange: handleSpaceChange,
    onCancelDraw: handleCancelDraw,
  });

  // Sync cameraRef whenever viewport store or exact canvas CSS dimensions update
  useEffect(() => {
    if (dragRef.current?.mode !== 'pan') {
      cameraRef.current = viewportToDbuCamera(viewport, size);
    }
  }, [viewport, size]);

  // Track exact unrounded CSS dimensions + devicePixelRatio via ResizeObserver
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateMeasuredSize = () => {
      const canvas = canvasRef.current;
      const rect = (canvas ?? el).getBoundingClientRect();
      const next: ScreenSize = {
        width: Math.max(1, rect.width),
        height: Math.max(1, rect.height),
      };
      const curDpr = window.devicePixelRatio || 1;
      dprRef.current = curDpr;
      sizeRef.current = next;
      cameraRef.current = viewportToDbuCamera(useLayoutStore.getState().viewport, next);
      if (canvas) {
        const w = Math.max(1, Math.round(next.width * curDpr));
        const h = Math.max(1, Math.round(next.height * curDpr));
        if (canvas.width !== w) canvas.width = w;
        if (canvas.height !== h) canvas.height = h;
      }
      useLayoutStore.getState().setCanvasSize(next);
      setSize((prev) => (prev.width === next.width && prev.height === next.height ? prev : next));
      setDpr((prev) => (prev === curDpr ? prev : curDpr));
      scheduleDraw();
    };
    updateMeasuredSize();
    const ro = new ResizeObserver(updateMeasuredSize);
    ro.observe(el);
    window.addEventListener('resize', updateMeasuredSize);
    const mq = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    mq.addEventListener('change', updateMeasuredSize);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateMeasuredSize);
      mq.removeEventListener('change', updateMeasuredSize);
    };
  }, [dpr, scheduleDraw]);

  // Redraw whenever reactive design/render state changes
  useEffect(() => {
    if (!cell) return;
    scheduleDraw();
  }, [
    cell,
    library,
    tech,
    viewport,
    size,
    dpr,
    theme,
    studioTheme,
    showGrid,
    showNetNames,
    showDrcMarkers,
    showPinLabels,
    coordUnit,
    maxHierarchyDepth,
    selectedItems,
    guides,
    rulers,
    preview,
    cursorWorld,
    highlightedNetRects,
    drcMarkers,
    scheduleDraw,
  ]);

  useEffect(() => {
    return () => {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    };
  }, []);

  // Native non-passive wheel listener for cursor-locked zoom + immediate synchronous draw
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheelNative = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const curSize: ScreenSize = {
        width: Math.max(1, rect.width),
        height: Math.max(1, rect.height),
      };
      const cssX = e.clientX - rect.left;
      const cssY = e.clientY - rect.top;
      const nextCam = zoomDbuCameraAt(
        cameraRef.current,
        cssX,
        cssY,
        wheelZoomFactor(e.deltaY, e.deltaMode, e.ctrlKey),
      );
      cameraRef.current = nextCam;
      scheduleDraw();
      const ls = useLayoutStore.getState();
      ls.setViewport(dbuCameraToViewport(nextCam, curSize));
      samplePointerCoords(canvas, curSize, e.clientX, e.clientY, nextCam);
    };
    canvas.addEventListener('wheel', onWheelNative, { passive: false });
    return () => {
      canvas.removeEventListener('wheel', onWheelNative);
    };
  }, [scheduleDraw]);

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const info = samplePointerCoords(
      canvasRef.current,
      sizeRef.current,
      e.clientX,
      e.clientY,
      cameraRef.current,
    );
    const out = handleCanvasPointerDown(
      e.button,
      e.shiftKey,
      spaceDownRef.current,
      polyPointsRef.current,
      info,
    );
    if (out.capture) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic pointer events without an active hardware pointer
      }
    }
    if (out.cancelDraw) handleCancelDraw();
    if (out.nextPolyPoints) {
      polyPointsRef.current = out.nextPolyPoints;
      setPolyPoints(out.nextPolyPoints);
    }
    if (out.preview !== undefined) {
      previewRef.current = out.preview;
      setPreview(out.preview);
    }
    if (out.drag) dragRef.current = out.drag;
    scheduleDraw();
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const info = samplePointerCoords(
      canvasRef.current,
      sizeRef.current,
      e.clientX,
      e.clientY,
      cameraRef.current,
    );
    if (!info.curCell) return;
    guidesRef.current = info.snapped.guides;
    setGuides(info.snapped.guides);
    const moveOut = handleCanvasPointerMove(info, polyPointsRef.current, dragRef.current);
    if (moveOut.nextCam) {
      cameraRef.current = moveOut.nextCam;
      scheduleDraw();
      info.ls.setViewport(dbuCameraToViewport(moveOut.nextCam, info.curSize));
      return;
    }
    if (moveOut.preview) {
      previewRef.current = moveOut.preview;
      setPreview(moveOut.preview);
    }
    scheduleDraw();
  };

  const endDrag = (e: React.PointerEvent<HTMLCanvasElement>, commit: boolean) => {
    const drag = dragRef.current;
    dragRef.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore if pointer was never captured
    }
    if (drag && commit) {
      const info = samplePointerCoords(
        canvasRef.current,
        sizeRef.current,
        e.clientX,
        e.clientY,
        cameraRef.current,
      );
      finishCanvasDrag(drag, info);
    }
    previewRef.current = null;
    setPreview(null);
    scheduleDraw();
  };

  const onDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const info = samplePointerCoords(
      canvasRef.current,
      sizeRef.current,
      e.clientX,
      e.clientY,
      cameraRef.current,
    );
    handleCanvasDoubleClick(info, polyPointsRef.current, handleCancelDraw);
  };

  return (
    <div
      ref={containerRef}
      className="relative flex-1 h-full w-full overflow-hidden p-0 border-0 select-none"
    >
      <canvas
        ref={canvasRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => {
          endDrag(e, true);
        }}
        onPointerCancel={(e) => {
          endDrag(e, false);
        }}
        onLostPointerCapture={() => {
          if (dragRef.current) {
            dragRef.current = null;
            previewRef.current = null;
            setPreview(null);
          }
        }}
        onContextMenu={(e) => {
          if (dragRef.current?.mode === 'pan') e.preventDefault();
        }}
        onDoubleClick={onDoubleClick}
        className={`block h-full w-full touch-none select-none ${
          spaceDown
            ? 'cursor-grab'
            : activeTool === 'select'
              ? 'cursor-default'
              : 'cursor-crosshair'
        }`}
      />
      <InputDebugOverlay />
    </div>
  );
}
