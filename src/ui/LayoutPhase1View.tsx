import { useState } from 'react';
import { Download, FilePlus2, FolderOpen, Layers, RotateCcw } from 'lucide-react';
import { flattenCell } from '../core';
import { deserializeLibrary, serializeLibrary } from '../io/json';
import { sharedFlattenCache, useDesignStore } from '../store/designStore';
import { formatDbu } from './formatUnits';
import { NotImplementedNotice } from './NotImplementedNotice';

export function LayoutPhase1View() {
  const library = useDesignStore((s) => s.library);
  const tech = useDesignStore((s) => s.tech);
  const activeCellName = useDesignStore((s) => s.activeCellName);
  const coordUnit = useDesignStore((s) => s.coordUnit);
  const setActiveCell = useDesignStore((s) => s.setActiveCell);
  const createCell = useDesignStore((s) => s.createCell);
  const setTopCell = useDesignStore((s) => s.setTopCell);
  const loadLibrary = useDesignStore((s) => s.loadLibrary);
  const resetToDefaultLibrary = useDesignStore((s) => s.resetToDefaultLibrary);

  const [newCellName, setNewCellName] = useState('');
  const [ioMessage, setIoMessage] = useState<string | null>(null);

  const activeCell = library.cells[activeCellName];
  const flattened = activeCell ? flattenCell(library, activeCellName, sharedFlattenCache) : null;

  const handleCreateCell = () => {
    if (!newCellName.trim()) return;
    createCell(newCellName.trim());
    setNewCellName('');
  };

  const handleExportJson = () => {
    const json = serializeLibrary(library);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${library.name}.vlsi.json`;
    a.click();
    URL.revokeObjectURL(url);
    setIoMessage(`Exported ${library.name}.vlsi.json`);
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = deserializeLibrary(text);
      loadLibrary(parsed);
      setIoMessage(`Loaded library "${parsed.name}" (${Object.keys(parsed.cells).length} cells)`);
    } catch (err) {
      setIoMessage(err instanceof Error ? err.message : String(err));
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="grid h-full grid-cols-1 gap-4 p-4 md:grid-cols-12">
      {/* Left: Cell Library */}
      <aside className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 md:col-span-4 lg:col-span-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Cell Library
          </h2>
          <button
            type="button"
            onClick={resetToDefaultLibrary}
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
            title="Reset to built-in standard cells"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={newCellName}
            onChange={(e) => {
              setNewCellName(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreateCell();
            }}
            placeholder="New cell name..."
            aria-label="New cell name"
            className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 text-sm focus:border-blue-500 focus:outline-none dark:border-slate-700"
          />
          <button
            type="button"
            onClick={handleCreateCell}
            className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            Add
          </button>
        </div>

        <ul className="divide-y divide-slate-200 overflow-y-auto rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          {Object.values(library.cells).map((cell) => {
            const isActive = cell.name === activeCellName;
            const isTop = cell.name === library.topCellName;
            return (
              <li key={cell.name}>
                <button
                  type="button"
                  onClick={() => {
                    setActiveCell(cell.name);
                  }}
                  className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm transition ${
                    isActive
                      ? 'bg-blue-600/15 font-medium text-blue-600 dark:text-blue-300'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <span className="truncate font-mono">{cell.name}</span>
                  <span className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    {isTop && (
                      <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                        TOP
                      </span>
                    )}
                    <span>{cell.shapes.length}s</span>
                    <span>{cell.instances.length}i</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        <div className="mt-auto flex flex-wrap gap-2 pt-2">
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            Export JSON
          </button>
          <label className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800">
            <FolderOpen className="h-3.5 w-3.5" />
            Import JSON
            <input
              type="file"
              accept=".json"
              onChange={(e) => {
                void handleImportJson(e);
              }}
              className="hidden"
            />
          </label>
        </div>
        {ioMessage && (
          <p className="text-xs text-slate-600 dark:text-slate-300" role="status">
            {ioMessage}
          </p>
        )}
      </aside>

      {/* Center: Canvas Placeholder + Active Cell Summary */}
      <section className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 md:col-span-8 lg:col-span-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
          <div>
            <h2 className="font-mono text-base font-semibold">{activeCellName}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {flattened?.bbox
                ? `Bounds: [${formatDbu(flattened.bbox.x1, coordUnit, tech)}, ${formatDbu(
                    flattened.bbox.y1,
                    coordUnit,
                    tech,
                  )}] to [${formatDbu(flattened.bbox.x2, coordUnit, tech)}, ${formatDbu(
                    flattened.bbox.y2,
                    coordUnit,
                    tech,
                  )}]`
                : 'Empty cell'}
            </p>
          </div>
          {activeCellName !== library.topCellName && (
            <button
              type="button"
              onClick={() => {
                setTopCell(activeCellName);
              }}
              className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              Set as Top Cell
            </button>
          )}
        </div>

        {activeCell && flattened && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Local Shapes</div>
              <div className="mt-1 font-mono text-lg font-semibold">{activeCell.shapes.length}</div>
            </div>
            <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Instances</div>
              <div className="mt-1 font-mono text-lg font-semibold">
                {activeCell.instances.length}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Flattened Shapes</div>
              <div className="mt-1 font-mono text-lg font-semibold">{flattened.shapes.length}</div>
            </div>
            <div className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <div className="text-xs text-slate-500 dark:text-slate-400">Ports</div>
              <div className="mt-1 font-mono text-lg font-semibold">{flattened.ports.length}</div>
            </div>
          </div>
        )}

        <NotImplementedNotice
          feature="Interactive 2D Layout Canvas"
          phase="Phase 2"
          summary="The core geometry engine, hierarchical cell model, undo/redo command stack, JSON serializer, and standard cells (INV, NAND2, NOR2, TGATE) are ready. The interactive Canvas 2D editor, drawing tools, snapping, and Magic .mag I/O will be built in Phase 2."
        />
      </section>

      {/* Right: Tech Layers */}
      <aside className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 md:col-span-12 lg:col-span-3">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-blue-500" />
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Tech Stack ({tech.rules.length} rules)
          </h2>
        </div>
        <div className="max-h-[420px] space-y-1 overflow-y-auto pr-1">
          {tech.layerOrder.map((layerId) => {
            const layer = tech.layers[layerId];
            return (
              <div
                key={layer.id}
                className="flex items-center justify-between rounded-md px-2 py-1.5 text-xs hover:bg-slate-100 dark:hover:bg-slate-800/60"
              >
                <div className="flex items-center gap-2">
                  <span
                    className="h-3.5 w-3.5 rounded-sm border border-white/20"
                    style={{ backgroundColor: layer.color }}
                  />
                  <span className="font-medium">{layer.name}</span>
                </div>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  {layer.gdsLayer}:{layer.gdsDatatype}
                </span>
              </div>
            );
          })}
        </div>
      </aside>
    </div>
  );
}
