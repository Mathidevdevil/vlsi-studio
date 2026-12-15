import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { wheelZoomFactor } from '../layout/viewport';
import { CreateSymbolDefCmd } from './commands';
import { compileSchematicSheet, computeWireJunctions } from './netlister';
import { SchematicInspector } from './SchematicInspector';
import { SchematicPalette } from './SchematicPalette';
import {
  IDLE_SCH_INTERACTION,
  applySchTransformOp,
  commitSchPointerUp,
  downloadSchematicJson,
  processSchPointerDown,
  type SchInteraction,
} from './schematicPointer';
import { SchematicSvgCanvas } from './SchematicSvgCanvas';
import { useSchematicStore, type SchematicTool } from './schematicStore';
import { SchematicToolbar } from './SchematicToolbar';
import { SCHEMATIC_GRID } from './symbols';
import type { SchematicProject, SchematicSheet } from './types';
import { useSchematicShortcuts } from './useSchematicShortcuts';
import {
  fitSchematicCamera,
  schScreenToWorld,
  zoomSchematicCameraAt,
  type SampledSchPoint,
  type SchRect,
  type SchScreenSize,
  type SchematicCamera,
} from './viewport';

export function SchematicView() {
  const project = useSchematicStore((s) => s.project);
  const activeTool = useSchematicStore((s) => s.activeTool);
  const placingKind = useSchematicStore((s) => s.placingKind);
  const placingSubcktName = useSchematicStore((s) => s.placingSubcktName);
  const selectedIds = useSchematicStore((s) => s.selectedIds);
  const highlightedNet = useSchematicStore((s) => s.highlightedNet);
  const fitRequestCount = useSchematicStore((s) => s.fitRequestCount);
  const canUndo = useSchematicStore((s) => s.canUndo);
  const canRedo = useSchematicStore((s) => s.canRedo);

  const setTool = useSchematicStore((s) => s.setTool);
  const startPlacing = useSchematicStore((s) => s.startPlacing);
  const setActiveSheet = useSchematicStore((s) => s.setActiveSheet);
  const createSheet = useSchematicStore((s) => s.createSheet);
  const setSelectedIds = useSchematicStore((s) => s.setSelectedIds);
  const requestFitToView = useSchematicStore((s) => s.requestFitToView);
  const executeCommand = useSchematicStore((s) => s.executeCommand);
  const undo = useSchematicStore((s) => s.undo);
  const redo = useSchematicStore((s) => s.redo);
  const loadProject = useSchematicStore((s) => s.loadProject);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const sizeRef = useRef<SchScreenSize>({ width: 800, height: 600 });
  const cameraRef = useRef<SchematicCamera>({ panX: 0, panY: 0, zoom: 1 });
  const interactionRef = useRef<SchInteraction>(IDLE_SCH_INTERACTION);
  const activeToolRef = useRef<SchematicTool>(activeTool);
  activeToolRef.current = activeTool;
  const wireStartRef = useRef<{ x: number; y: number } | null>(null);
  const spaceDownRef = useRef(false);

  const sheet = project.sheets[project.activeSheetName];
  const sheetRef = useRef<SchematicSheet | undefined>(sheet);
  sheetRef.current = sheet;
  const projectRef = useRef<SchematicProject>(project);
  projectRef.current = project;

  const [camera, setCamera] = useState<SchematicCamera>(cameraRef.current);
  const [wireStart, setWireStart] = useState<{ x: number; y: number } | null>(null);
  const [cursorPt, setCursorPt] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [cursorVisible, setCursorVisible] = useState(false);
  const [movingPositions, setMovingPositions] = useState<Record<string, { x: number; y: number }>>(
    {},
  );
  const [marqueeRect, setMarqueeRect] = useState<SchRect | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const [isPanning, setIsPanning] = useState(false);

  const junctions = useMemo(() => (sheet ? computeWireJunctions(sheet) : []), [sheet]);
  const compiled = useMemo(
    () => (sheet ? compileSchematicSheet(project, sheet.name) : null),
    [project, sheet],
  );

  const applyCamera = useCallback((next: SchematicCamera) => {
    cameraRef.current = next;
    setCamera(next);
  }, []);

  const fitToView = useCallback(() => {
    applyCamera(fitSchematicCamera(sheetRef.current, sizeRef.current));
  }, [applyCamera]);

  const handleContainerResize = useCallback(
    (next: SchScreenSize) => {
      const wasZero = sizeRef.current.width <= 1 || sizeRef.current.height <= 1;
      sizeRef.current = next;
      if (wasZero) applyCamera(fitSchematicCamera(sheetRef.current, next));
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
      return { cssX, cssY, ...schScreenToWorld(cam, cssX, cssY, SCHEMATIC_GRID) };
    },
    [],
  );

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
  }, []);

  useSchematicShortcuts({
    sheet,
    selectedIds,
    onSpaceChange,
    onEscape,
    onFitView: fitToView,
    setTool,
    setSelectedIds,
    executeCommand,
  });

  const handleWheelZoom = useCallback(
    (cssX: number, cssY: number, deltaY: number, deltaMode: number, ctrlKey: boolean) => {
      const next = zoomSchematicCameraAt(
        cameraRef.current,
        cssX,
        cssY,
        wheelZoomFactor(deltaY, deltaMode, ctrlKey),
      );
      applyCamera(next);
      const sampled = schScreenToWorld(next, cssX, cssY, SCHEMATIC_GRID);
      setCursorPt({ x: sampled.x, y: sampled.y });
    },
    [applyCamera],
  );

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const curSheet = sheetRef.current;
    if (!curSheet) return;
    const pt = screenToWorld(e.clientX, e.clientY);
    setCursorVisible(true);
    setCursorPt({ x: pt.x, y: pt.y });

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
    if (outcome.capture) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic pointer events without an active hardware pointer
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = screenToWorld(e.clientX, e.clientY);
    setCursorVisible(true);
    setCursorPt({ x: pt.x, y: pt.y });
    const drag = interactionRef.current;
    if (drag.mode === 'panning') {
      applyCamera({
        panX: drag.startCam.panX + (pt.cssX - drag.startCss.x),
        panY: drag.startCam.panY + (pt.cssY - drag.startCss.y),
        zoom: drag.startCam.zoom,
      });
    } else if (drag.mode === 'moving') {
      const dx = pt.x - drag.startWorld.x;
      const dy = pt.y - drag.startWorld.y;
      const nextPos: Record<string, { x: number; y: number }> = {};
      for (const inst of drag.initialInstances) {
        nextPos[inst.id] = { x: inst.x + dx, y: inst.y + dy };
      }
      setMovingPositions(nextPos);
    } else if (drag.mode === 'marquee') {
      setMarqueeRect({ x1: drag.startRaw.x, y1: drag.startRaw.y, x2: pt.rawX, y2: pt.rawY });
    }
  };

  const endPointerInteraction = (e: React.PointerEvent<SVGSVGElement>, commit: boolean) => {
    const drag = interactionRef.current;
    const pt = drag.mode !== 'idle' && commit ? screenToWorld(e.clientX, e.clientY) : null;
    interactionRef.current = IDLE_SCH_INTERACTION;
    setIsPanning(false);
    setMovingPositions({});
    setMarqueeRect(null);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore if pointer was not captured
    }
    const curSheet = sheetRef.current;
    if (!curSheet || !pt) return;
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
  };

  const rotateOrMirrorSelected = (op: 'rotate' | 'mirror' | 'copy') => {
    if (sheet) applySchTransformOp(sheet, selectedIds, op, executeCommand);
  };

  const createSymbolFromCurrent = () => {
    if (!sheet || !compiled) return;
    const ports = compiled.netlist.ports.filter((p) => p !== 'VDD' && p !== 'VSS');
    const pins = (ports.length > 0 ? ports : ['IN', 'OUT']).map((name, idx) => ({
      name,
      dx: idx % 2 === 0 ? -40 : 40,
      dy: -20 + Math.floor(idx / 2) * 20,
    }));
    executeCommand(new CreateSymbolDefCmd({ name: sheet.name, pins, sheetName: sheet.name }));
  };

  const importJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const parsed = JSON.parse(await f.text()) as SchematicProject;
    if (parsed.activeSheetName) loadProject(parsed);
    e.target.value = '';
  };

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <SchematicToolbar
        project={project}
        activeTool={activeTool}
        canUndo={canUndo}
        canRedo={canRedo}
        onSetTool={setTool}
        onClearWire={() => {
          wireStartRef.current = null;
          setWireStart(null);
        }}
        onRotate={() => {
          rotateOrMirrorSelected('rotate');
        }}
        onMirror={() => {
          rotateOrMirrorSelected('mirror');
        }}
        onCopy={() => {
          rotateOrMirrorSelected('copy');
        }}
        onUndo={undo}
        onRedo={redo}
        onFitView={() => {
          fitToView();
          requestFitToView();
        }}
        onSelectSheet={setActiveSheet}
        onNewSheet={() => {
          const nm = window.prompt('New sheet name:', 'MY_CELL');
          if (nm) createSheet(nm);
        }}
        onCreateSymbol={createSymbolFromCurrent}
        onExportJson={() => {
          downloadSchematicJson(project);
        }}
        onImportJson={(e) => {
          void importJson(e);
        }}
      />

      <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-12">
        <SchematicPalette
          placingKind={placingKind}
          customSymbols={project.customSymbols}
          onPlace={startPlacing}
        />

        <SchematicSvgCanvas
          project={project}
          sheet={sheet}
          activeTool={activeTool}
          selectedIds={selectedIds}
          highlightedNet={highlightedNet}
          wireNetMap={compiled?.wireNetMap ?? {}}
          junctions={junctions}
          camera={camera}
          wireStart={wireStart}
          cursorPt={cursorPt}
          cursorVisible={cursorVisible}
          movingPositions={movingPositions}
          marqueeRect={marqueeRect}
          spaceDown={spaceDown}
          isPanning={isPanning}
          onSvgRef={(el) => {
            svgRef.current = el;
          }}
          onContainerResize={handleContainerResize}
          onWheelZoom={handleWheelZoom}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => {
            endPointerInteraction(e, true);
          }}
          onPointerCancel={(e) => {
            endPointerInteraction(e, false);
          }}
          onLostPointerCapture={() => {
            if (interactionRef.current.mode !== 'idle') {
              interactionRef.current = IDLE_SCH_INTERACTION;
              setIsPanning(false);
              setMovingPositions({});
              setMarqueeRect(null);
            }
          }}
          onPointerLeave={() => {
            if (interactionRef.current.mode === 'idle') setCursorVisible(false);
          }}
        />

        <div className="min-h-0 md:col-span-3">
          <SchematicInspector />
        </div>
      </div>
    </div>
  );
}
