import { useEffect, useState } from 'react';
import {
  ChevronRight,
  Download,
  Eraser,
  FilePlus,
  FolderOpen,
  HelpCircle,
  Maximize2,
  MousePointer,
  Move,
  MoveHorizontal,
  PenTool,
  Route,
  Ruler,
  Square,
  Tag,
} from 'lucide-react';
import { getCellBoundingBox } from '../core/flatten';
import { clearAutosaveSnapshot, loadAutosaveSnapshot, saveAutosaveSnapshot } from '../io/autosave';
import { exportLibraryToGdsii, importGdsiiToLibrary } from '../io/gdsii';
import { deserializeLibrary, serializeLibrary } from '../io/json';
import { exportCellToMag, importCellFromMag, mergeImportedMagIntoLibrary } from '../io/mag';
import { sharedFlattenCache, useDesignStore } from '../store/designStore';
import { formatDbu } from '../ui/formatUnits';
import { LayoutCanvas } from './LayoutCanvas';
import { LayoutDialogs } from './LayoutDialogs';
import { LayoutPanels } from './LayoutPanels';
import { RightInspectorTabs } from './RightInspectorTabs';
import { useLayoutStore, type LayoutTool } from './layoutStore';
import { fitBoundsViewport } from './viewport';

const TOOLS: ReadonlyArray<{
  id: LayoutTool;
  label: string;
  key: string;
  icon: typeof MousePointer;
}> = [
  { id: 'select', label: 'Select', key: 'V', icon: MousePointer },
  { id: 'move', label: 'Move', key: 'M', icon: Move },
  { id: 'rect', label: 'Rect', key: 'R', icon: Square },
  { id: 'polygon', label: 'Poly', key: 'P', icon: PenTool },
  { id: 'path', label: 'Path', key: 'W', icon: Route },
  { id: 'label', label: 'Label', key: 'T', icon: Tag },
  { id: 'ruler', label: 'Ruler', key: 'K', icon: Ruler },
  { id: 'stretch', label: 'Stretch', key: 'S', icon: MoveHorizontal },
];

export function LayoutEditorView() {
  const library = useDesignStore((s) => s.library);
  const tech = useDesignStore((s) => s.tech);
  const activeCellName = useDesignStore((s) => s.activeCellName);
  const coordUnit = useDesignStore((s) => s.coordUnit);
  const setActiveCell = useDesignStore((s) => s.setActiveCell);
  const loadLibrary = useDesignStore((s) => s.loadLibrary);
  const resetToDefaultLibrary = useDesignStore((s) => s.resetToDefaultLibrary);

  const activeTool = useLayoutStore((s) => s.activeTool);
  const pathWidthDbu = useLayoutStore((s) => s.pathWidthDbu);
  const cursorWorld = useLayoutStore((s) => s.cursorWorld);
  const hierarchyStack = useLayoutStore((s) => s.hierarchyStack);
  const viewport = useLayoutStore((s) => s.viewport);
  const showInputDebug = useLayoutStore((s) => s.showInputDebug);
  const setTool = useLayoutStore((s) => s.setTool);
  const setPathWidthDbu = useLayoutStore((s) => s.setPathWidthDbu);
  const setViewport = useLayoutStore((s) => s.setViewport);
  const popHierarchyTo = useLayoutStore((s) => s.popHierarchyTo);
  const clearRulers = useLayoutStore((s) => s.clearRulers);
  const setShowShortcutsModal = useLayoutStore((s) => s.setShowShortcutsModal);
  const toggleInputDebug = useLayoutStore((s) => s.toggleInputDebug);

  const [recoveryInfo, setRecoveryInfo] = useState<{
    savedAt: number;
    library: typeof library;
  } | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Check IndexedDB autosave once on mount
  useEffect(() => {
    void loadAutosaveSnapshot().then((res) => {
      if (res && res.snapshot.savedAt > 0) {
        setRecoveryInfo({ savedAt: res.snapshot.savedAt, library: res.library });
      }
    });
  }, []);

  // Debounced autosave to IndexedDB when library changes
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void saveAutosaveSnapshot(library);
    }, 1500);
    return () => {
      window.clearTimeout(timer);
    };
  }, [library]);

  const handleFit = () => {
    const bbox = getCellBoundingBox(library, activeCellName, sharedFlattenCache);
    setViewport(fitBoundsViewport(bbox, useLayoutStore.getState().canvasSize));
  };

  const downloadBlob = (content: BlobPart, filename: string, mime: string) => {
    const url = URL.createObjectURL(new Blob([content], { type: mime }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    downloadBlob(serializeLibrary(library), `${library.name}.vlsi.json`, 'application/json');
  };

  const handleExportMag = () => {
    const cell = library.cells[activeCellName];
    if (!cell) return;
    downloadBlob(exportCellToMag(cell), `${cell.name}.mag`, 'text/plain');
    setStatusMsg(`Exported ${cell.name}.mag`);
  };

  const handleExportGds = () => {
    const bytes = exportLibraryToGdsii(library, tech);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    downloadBlob(copy.buffer, `${library.name}.gds`, 'application/octet-stream');
    setStatusMsg(`Exported ${library.name}.gds`);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (file.name.toLowerCase().endsWith('.gds') || file.name.toLowerCase().endsWith('.gds2')) {
        const buf = await file.arrayBuffer();
        const importedLib = importGdsiiToLibrary(
          new Uint8Array(buf),
          tech,
          file.name.replace(/\.gds2?$/i, ''),
        );
        loadLibrary(importedLib);
        setActiveCell(importedLib.topCellName);
        setStatusMsg(`Imported ${file.name} (${Object.keys(importedLib.cells).length} cells)`);
      } else {
        const text = await file.text();
        if (file.name.endsWith('.mag')) {
          const cellName = file.name.replace(/\.mag$/i, '') || 'MAG_IMPORT';
          const imported = importCellFromMag(text, cellName);
          loadLibrary(mergeImportedMagIntoLibrary(library, imported));
          setActiveCell(cellName);
          setStatusMsg(`Imported ${file.name} into cell ${cellName}`);
        } else {
          const parsed = deserializeLibrary(text);
          loadLibrary(parsed);
          setStatusMsg(`Loaded ${parsed.name}`);
        }
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : String(err));
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="flex h-[calc(100vh-52px)] flex-col overflow-hidden">
      {recoveryInfo && (
        <div className="flex items-center justify-between border-b border-blue-500/30 bg-blue-500/10 px-4 py-1.5 text-xs">
          <span>
            Autosaved session found from {new Date(recoveryInfo.savedAt).toLocaleTimeString()} (
            {recoveryInfo.library.name}). Restore?
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                loadLibrary(recoveryInfo.library);
                setRecoveryInfo(null);
              }}
              className="rounded bg-blue-600 px-2.5 py-0.5 text-white"
            >
              Restore
            </button>
            <button
              type="button"
              onClick={() => {
                void clearAutosaveSnapshot();
                setRecoveryInfo(null);
              }}
              className="rounded border border-slate-400 px-2.5 py-0.5 dark:border-slate-600"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Top Layout Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-1">
          {TOOLS.map(({ id, label, key, icon: Icon }) => (
            <button
              key={id}
              type="button"
              data-tour={`tool-${id}`}
              aria-label={`${label} tool (${key})`}
              onClick={() => {
                setTool(id);
              }}
              title={`${label} (${key})`}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 font-medium transition ${
                activeTool === id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{label}</span>
            </button>
          ))}

          {activeTool === 'path' && (
            <label className="ml-2 inline-flex items-center gap-1 text-[11px]">
              Width(nm):
              <input
                type="number"
                step={10}
                value={pathWidthDbu}
                onChange={(e) => {
                  setPathWidthDbu(Number(e.target.value));
                }}
                className="w-16 rounded border border-slate-300 bg-transparent px-1.5 py-0.5 font-mono dark:border-slate-700"
              />
            </label>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleFit}
            title="Fit to View (F)"
            className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            Fit
          </button>
          <button
            type="button"
            onClick={clearRulers}
            title="Clear Rulers"
            className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <Eraser className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={resetToDefaultLibrary}
            title="New Default Project"
            className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <FilePlus className="h-3.5 w-3.5" />
            New
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            JSON
          </button>
          <button
            type="button"
            onClick={handleExportMag}
            className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            .MAG
          </button>
          <button
            type="button"
            onClick={handleExportGds}
            data-tour="export-gds"
            title="Export GDSII (.gds)"
            className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            .GDS
          </button>
          <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-300 px-2 py-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800">
            <FolderOpen className="h-3.5 w-3.5" />
            Open
            <input
              type="file"
              accept=".json,.mag,.gds,.gds2"
              onChange={(e) => {
                void handleImportFile(e);
              }}
              className="hidden"
            />
          </label>
          <button
            type="button"
            onClick={() => {
              setShowShortcutsModal(true);
            }}
            title="Keyboard Shortcuts (?)"
            aria-label="Keyboard Shortcuts"
            className="rounded border border-slate-300 p-1 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <HelpCircle className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Hierarchy Breadcrumb */}
      <div className="flex items-center justify-between border-b border-slate-200 bg-slate-100 px-3 py-1 text-[11px] dark:border-slate-800 dark:bg-slate-950">
        <div className="flex items-center gap-1 font-mono">
          <button
            type="button"
            onClick={() => {
              const rootName = hierarchyStack[0]?.cellName ?? activeCellName;
              popHierarchyTo(-1);
              setActiveCell(rootName);
            }}
            className="text-blue-500 hover:underline"
          >
            {hierarchyStack[0]?.cellName ?? activeCellName}
          </button>
          {hierarchyStack.map((frame, idx) => (
            <span key={`${frame.instanceId}_${idx}`} className="flex items-center gap-1">
              <ChevronRight className="h-3 w-3 text-slate-400" />
              <button
                type="button"
                onClick={() => {
                  const targetCell =
                    idx === hierarchyStack.length - 1
                      ? activeCellName
                      : hierarchyStack[idx + 1]?.cellName;
                  popHierarchyTo(idx);
                  if (targetCell) setActiveCell(targetCell);
                }}
                className="text-slate-600 hover:underline dark:text-slate-300"
              >
                {frame.instanceId}
              </button>
            </span>
          ))}
          {hierarchyStack.length > 0 && (
            <span className="flex items-center gap-1 text-slate-400">
              <ChevronRight className="h-3 w-3" />
              <strong className="text-slate-900 dark:text-slate-100">{activeCellName}</strong>
            </span>
          )}
        </div>
        <div className="flex items-center gap-3 font-mono text-slate-500 dark:text-slate-400">
          {statusMsg && <span className="text-emerald-500">{statusMsg}</span>}
          <span>
            X: {formatDbu(cursorWorld.x, coordUnit, tech)} | Y:{' '}
            {formatDbu(cursorWorld.y, coordUnit, tech)}
          </span>
          <span>Zoom: {Math.round(viewport.scale * 1000)}%</span>
          <button
            type="button"
            onClick={toggleInputDebug}
            aria-pressed={showInputDebug}
            className={`rounded border px-1.5 py-0.5 text-[10px] ${
              showInputDebug
                ? 'border-cyan-500 bg-cyan-500/20 text-cyan-300'
                : 'border-slate-300 hover:bg-slate-200 dark:border-slate-700 dark:hover:bg-slate-800'
            }`}
          >
            Input debug
          </button>
        </div>
      </div>

      {/* Main 3-Pane Workspace */}
      <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-12">
        <div className="hidden min-h-0 md:col-span-3 md:block lg:col-span-2">
          <LayoutPanels />
        </div>
        <div
          data-tour="layout-canvas"
          className="relative min-h-[300px] md:col-span-6 lg:col-span-7"
        >
          <LayoutCanvas />
        </div>
        <div className="min-h-0 md:col-span-3 lg:col-span-3">
          <RightInspectorTabs />
        </div>
      </div>

      <LayoutDialogs />
    </div>
  );
}
