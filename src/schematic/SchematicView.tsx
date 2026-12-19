import { useMemo, useState } from 'react';
import { compileSchematicSheet, computeWireJunctions } from './netlister';
import {
  buildSymbolFromPorts,
  downloadSchematicJson,
  importSchematicJsonFile,
} from './schematicHelpers';
import { SchematicInspector } from './SchematicInspector';
import { SchematicPalette } from './SchematicPalette';
import { applySchTransformOp } from './schematicPointer';
import { useSchematicStore } from './schematicStore';
import { SchematicSvgCanvas } from './SchematicSvgCanvas';
import { SchematicToolbar } from './SchematicToolbar';
import { useSchematicCanvas } from './useSchematicCanvas';
import { useSchematicSearch } from './useSchematicSearch';
import { useSchematicShortcuts } from './useSchematicShortcuts';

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
  const setHighlightedNet = useSchematicStore((s) => s.setHighlightedNet);
  const requestFitToView = useSchematicStore((s) => s.requestFitToView);
  const executeCommand = useSchematicStore((s) => s.executeCommand);
  const undo = useSchematicStore((s) => s.undo);
  const redo = useSchematicStore((s) => s.redo);
  const loadProject = useSchematicStore((s) => s.loadProject);

  const [minimapOpen, setMinimapOpen] = useState(true);
  const sheet = project.sheets[project.activeSheetName];
  const junctions = useMemo(() => (sheet ? computeWireJunctions(sheet) : []), [sheet]);
  const compiled = useMemo(
    () => (sheet ? compileSchematicSheet(project, sheet.name) : null),
    [project, sheet],
  );

  const cv = useSchematicCanvas({
    project,
    sheet,
    activeTool,
    placingKind,
    placingSubcktName,
    fitRequestCount,
    setTool,
    setSelectedIds,
    executeCommand,
  });

  const search = useSchematicSearch({
    sheet,
    customSymbols: project.customSymbols,
    wireNetMap: compiled?.wireNetMap ?? {},
    sizeRef: cv.sizeRef,
    applyCamera: cv.applyCamera,
    setSelectedIds,
    setHighlightedNet,
  });

  useSchematicShortcuts({
    sheet,
    selectedIds,
    onSpaceChange: cv.onSpaceChange,
    onEscape: cv.onEscape,
    onFitView: cv.fitToView,
    onFocusSearch: search.focusSearchInput,
    setTool,
    setSelectedIds,
    executeCommand,
  });

  const handleOp = (op: 'rotate' | 'mirror' | 'copy') => () => {
    if (sheet) applySchTransformOp(sheet, selectedIds, op, executeCommand);
  };
  const createSymbolFromCurrent = () => {
    if (sheet && compiled) buildSymbolFromPorts(sheet.name, compiled.netlist.ports, executeCommand);
  };

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden">
      <SchematicToolbar
        project={project}
        activeTool={activeTool}
        canUndo={canUndo}
        canRedo={canRedo}
        minimapOpen={minimapOpen}
        searchQuery={search.searchQuery}
        searchCount={search.searchCount}
        searchIndex={search.searchIndex}
        searchInputRef={search.searchInputRef}
        onSetTool={setTool}
        onClearWire={cv.onEscape}
        onToggleMinimap={() => {
          setMinimapOpen((v) => !v);
        }}
        onSearchChange={search.onSearchChange}
        onSearchStep={search.stepSearch}
        onClearSearch={search.clearSearch}
        onRotate={handleOp('rotate')}
        onMirror={handleOp('mirror')}
        onCopy={handleOp('copy')}
        onUndo={undo}
        onRedo={redo}
        onFitView={() => {
          cv.fitToView();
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
          void importSchematicJsonFile(e, loadProject);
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
          hoveredHit={cv.hoveredHit}
          highlightedNet={highlightedNet}
          wireNetMap={compiled?.wireNetMap ?? {}}
          junctions={junctions}
          camera={cv.camera}
          wireStart={cv.wireStart}
          cursorPt={cv.cursorPt}
          snappedPin={cv.snappedPin}
          cursorVisible={cv.cursorVisible}
          movingPositions={cv.movingPositions}
          marqueeRect={cv.marqueeRect}
          spaceDown={cv.spaceDown}
          isPanning={cv.isPanning}
          minimapOpen={minimapOpen}
          onPanToWorld={cv.panToWorld}
          onSvgRef={(el) => {
            cv.svgRef.current = el;
          }}
          onContainerResize={cv.handleContainerResize}
          onWheelZoom={cv.handleWheelZoom}
          onPointerDown={cv.handlePointerDown}
          onPointerMove={cv.handlePointerMove}
          onPointerUp={(e) => {
            cv.endPointerInteraction(e, true);
          }}
          onPointerCancel={(e) => {
            cv.endPointerInteraction(e, false);
          }}
          onLostPointerCapture={cv.resetInteraction}
          onPointerLeave={cv.clearHover}
        />

        <div className="min-h-0 md:col-span-3">
          <SchematicInspector />
        </div>
      </div>
    </div>
  );
}
