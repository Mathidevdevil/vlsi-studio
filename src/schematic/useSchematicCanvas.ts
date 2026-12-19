import { useCallback, useEffect, useRef, useState } from 'react';
import { useLayoutStore } from '../layout/layoutStore';
import { wheelZoomFactor } from '../layout/viewport';
import type { SchematicCommand } from './commands';
import { publishSchReadout, tryCapturePointer, tryReleaseCapture } from './schematicHelpers';
import {
  IDLE_SCH_INTERACTION,
  commitSchPointerUp,
  computeSchPointerMove,
  processSchPointerDown,
  type SchInteraction,
} from './schematicPointer';
import { useSchematicStore, type SchematicTool } from './schematicStore';
import { SCHEMATIC_GRID } from './symbols';
import type { SchematicProject, SchematicSheet, SymbolKind } from './types';
import {
  fitSchBoxCamera,
  fitSchematicCamera,
  hitTestSchematic,
  snapSchematicPoint,
  zoomSchematicCameraAt,
  type SampledSchPoint,
  type SchHitResult,
  type SchRect,
  type SchScreenSize,
  type SchematicCamera,
  type SnappedSchPin,
} from './viewport';

interface UseSchematicCanvasOpts {
  readonly project: SchematicProject;
  readonly sheet: SchematicSheet | undefined;
  readonly activeTool: SchematicTool;
  readonly placingKind: SymbolKind | null;
  readonly placingSubcktName: string | null;
  readonly fitRequestCount: number;
  readonly setTool: (tool: SchematicTool) => void;
  readonly setSelectedIds: (ids: readonly string[]) => void;
  readonly executeCommand: (cmd: SchematicCommand) => void;
}

export function useSchematicCanvas({
  project,
  sheet,
  activeTool,
  placingKind,
  placingSubcktName,
  fitRequestCount,
  setTool,
  setSelectedIds,
  executeCommand,
}: UseSchematicCanvasOpts) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const sizeRef = useRef<SchScreenSize>({ width: 800, height: 600 });
  const hasMeasuredRef = useRef(false);
  const cameraRef = useRef<SchematicCamera>({ panX: 0, panY: 0, zoom: 1 });
  const interactionRef = useRef<SchInteraction>(IDLE_SCH_INTERACTION);
  const activeToolRef = useRef<SchematicTool>(activeTool);
  activeToolRef.current = activeTool;
  const wireStartRef = useRef<{ x: number; y: number } | null>(null);
  const spaceDownRef = useRef(false);
  const sheetRef = useRef<SchematicSheet | undefined>(sheet);
  sheetRef.current = sheet;
  const projectRef = useRef<SchematicProject>(project);
  projectRef.current = project;

  const [camera, setCamera] = useState<SchematicCamera>(cameraRef.current);
  const [wireStart, setWireStart] = useState<{ x: number; y: number } | null>(null);
  const [cursorPt, setCursorPt] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [snappedPin, setSnappedPin] = useState<SnappedSchPin | null>(null);
  const [hoveredHit, setHoveredHit] = useState<SchHitResult | null>(null);
  const [cursorVisible, setCursorVisible] = useState(false);
  const [movingPositions, setMovingPositions] = useState<Record<string, { x: number; y: number }>>(
    {},
  );
  const [marqueeRect, setMarqueeRect] = useState<SchRect | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const [isPanning, setIsPanning] = useState(false);

  const applyCamera = useCallback((next: SchematicCamera) => {
    cameraRef.current = next;
    setCamera(next);
  }, []);

  const fitToView = useCallback(() => {
    const fitted = fitSchematicCamera(
      sheetRef.current,
      sizeRef.current,
      projectRef.current.customSymbols,
    );
    applyCamera(fitted);
    useLayoutStore.getState().setSchematicReadout({
      x: 0,
      y: 0,
      delta: null,
      grid: SCHEMATIC_GRID,
      zoom: fitted.zoom,
      tool: activeToolRef.current,
      snappedPin: null,
    });
  }, [applyCamera]);

  const handleContainerResize = useCallback(
    (next: SchScreenSize) => {
      const needInitialFit = !hasMeasuredRef.current && next.width > 1 && next.height > 1;
      if (next.width > 1 && next.height > 1) hasMeasuredRef.current = true;
      sizeRef.current = next;
      if (needInitialFit) {
        applyCamera(fitSchematicCamera(sheetRef.current, next, projectRef.current.customSymbols));
      }
    },
    [applyCamera],
  );

  useEffect(() => {
    fitToView();
  }, [fitRequestCount, project.activeSheetName, fitToView]);

  const screenToWorld = useCallback(
    (clientX: number, clientY: number, camOverride?: SchematicCamera): SampledSchPoint => {
      const rect = svgRef.current?.getBoundingClientRect();
      const cssX = rect ? clientX - rect.left : clientX;
      const cssY = rect ? clientY - rect.top : clientY;
      const cam = camOverride ?? cameraRef.current;
      const drag = interactionRef.current;
      const tool = activeToolRef.current;
      const enablePinSnap =
        drag.mode === 'wiring' ||
        (drag.mode === 'idle' && (tool === 'wire' || tool === 'label' || tool === 'select'));
      return snapSchematicPoint(
        sheetRef.current,
        projectRef.current.customSymbols,
        cam,
        cssX,
        cssY,
        SCHEMATIC_GRID,
        enablePinSnap,
      );
    },
    [],
  );

  const publishReadout = useCallback((pt: SampledSchPoint, cam: SchematicCamera) => {
    publishSchReadout(pt, cam, interactionRef.current, activeToolRef.current, wireStartRef.current);
  }, []);

  const onSpaceChange = useCallback((down: boolean) => {
    spaceDownRef.current = down;
    setSpaceDown(down);
  }, []);

  const onEscape = useCallback(() => {
    wireStartRef.current = null;
    interactionRef.current = IDLE_SCH_INTERACTION;
    setWireStart(null);
    setMovingPositions({});
    setMarqueeRect(null);
    setIsPanning(false);
    setSnappedPin(null);
  }, []);

  const resetInteraction = useCallback(() => {
    if (interactionRef.current.mode === 'idle') return;
    interactionRef.current = IDLE_SCH_INTERACTION;
    setIsPanning(false);
    setMovingPositions({});
    setMarqueeRect(null);
  }, []);

  const handleWheelZoom = useCallback(
    (cssX: number, cssY: number, deltaY: number, deltaMode: number, ctrlKey: boolean) => {
      const next = zoomSchematicCameraAt(
        cameraRef.current,
        cssX,
        cssY,
        wheelZoomFactor(deltaY, deltaMode, ctrlKey),
      );
      applyCamera(next);
      const sampled = snapSchematicPoint(
        sheetRef.current,
        projectRef.current.customSymbols,
        next,
        cssX,
        cssY,
        SCHEMATIC_GRID,
        activeToolRef.current === 'wire' || activeToolRef.current === 'select',
      );
      setCursorPt({ x: sampled.x, y: sampled.y });
      setSnappedPin(sampled.snappedPin ?? null);
      publishReadout(sampled, next);
    },
    [applyCamera, publishReadout],
  );

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const curSheet = sheetRef.current;
    if (!curSheet) return;
    const pt = screenToWorld(e.clientX, e.clientY);
    setCursorVisible(true);
    setCursorPt({ x: pt.x, y: pt.y });
    setSnappedPin(pt.snappedPin ?? null);

    const outcome = processSchPointerDown({
      button: e.button,
      shiftKey: e.shiftKey,
      altKey: e.altKey,
      spaceDown: spaceDownRef.current,
      pt,
      camera: cameraRef.current,
      tool: activeToolRef.current,
      placingKind,
      placingSubcktName,
      sheet: curSheet,
      project: projectRef.current,
      selectedIds: useSchematicStore.getState().selectedIds,
      wireStart: wireStartRef.current,
      setTool,
      setSelectedIds,
      executeCommand,
    });
    interactionRef.current = outcome.interaction;
    setIsPanning(outcome.isPanning);
    if (outcome.nextWireStart !== undefined) {
      wireStartRef.current = outcome.nextWireStart;
      setWireStart(outcome.nextWireStart);
    }
    if (outcome.nextMarquee !== undefined) setMarqueeRect(outcome.nextMarquee);
    if (outcome.capture) tryCapturePointer(e.currentTarget, e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = screenToWorld(e.clientX, e.clientY);
    setCursorVisible(true);
    setCursorPt({ x: pt.x, y: pt.y });
    setSnappedPin(pt.snappedPin ?? null);
    const out = computeSchPointerMove(interactionRef.current, pt);
    if (out.nextCam) {
      applyCamera(out.nextCam);
      publishReadout(pt, out.nextCam);
      return;
    }
    if (out.movingPositions) setMovingPositions(out.movingPositions);
    if (out.marqueeRect) setMarqueeRect(out.marqueeRect);
    if (interactionRef.current.mode === 'idle' && sheetRef.current) {
      setHoveredHit(
        hitTestSchematic(
          sheetRef.current,
          projectRef.current.customSymbols,
          pt.rawX,
          pt.rawY,
          12,
          cameraRef.current.zoom,
        ),
      );
    } else {
      setHoveredHit(null);
    }
    publishReadout(pt, cameraRef.current);
  };

  const endPointerInteraction = (e: React.PointerEvent<SVGSVGElement>, commit: boolean) => {
    const drag = interactionRef.current;
    const pt = drag.mode !== 'idle' && commit ? screenToWorld(e.clientX, e.clientY) : null;
    interactionRef.current = IDLE_SCH_INTERACTION;
    setIsPanning(false);
    setMovingPositions({});
    setMarqueeRect(null);
    tryReleaseCapture(e.currentTarget, e.pointerId);
    const curSheet = sheetRef.current;
    if (curSheet && pt) {
      const res = commitSchPointerUp(
        drag,
        pt,
        e.shiftKey,
        curSheet,
        useSchematicStore.getState().selectedIds,
        executeCommand,
        setSelectedIds,
      );
      if (res.clearWire) {
        wireStartRef.current = null;
        setWireStart(null);
      }
      if (res.zoomBox) {
        const nextCam = fitSchBoxCamera(res.zoomBox, sizeRef.current);
        applyCamera(nextCam);
        setTool('select');
        publishSchReadout(pt, nextCam, IDLE_SCH_INTERACTION, 'select', wireStartRef.current);
        return;
      }
      if (drag.mode === 'zoombox') setTool('select');
      publishReadout(pt, cameraRef.current);
    }
  };

  const panToWorld = useCallback(
    (wx: number, wy: number) => {
      const z = cameraRef.current.zoom;
      applyCamera({
        panX: sizeRef.current.width / 2 - wx * z,
        panY: sizeRef.current.height / 2 - wy * z,
        zoom: z,
      });
    },
    [applyCamera],
  );

  const clearHover = useCallback(() => {
    if (interactionRef.current.mode === 'idle') {
      setCursorVisible(false);
      setSnappedPin(null);
      setHoveredHit(null);
    }
  }, []);

  return {
    svgRef,
    sizeRef,
    camera,
    applyCamera,
    wireStart,
    cursorPt,
    snappedPin,
    hoveredHit,
    cursorVisible,
    movingPositions,
    marqueeRect,
    spaceDown,
    isPanning,
    fitToView,
    handleContainerResize,
    onSpaceChange,
    onEscape,
    resetInteraction,
    handleWheelZoom,
    handlePointerDown,
    handlePointerMove,
    endPointerInteraction,
    panToWorld,
    clearHover,
  };
}
