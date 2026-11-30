import { useState } from 'react';
import { Eye, EyeOff, FilePlus2, Lock, PlusSquare, Trash2, Unlock } from 'lucide-react';
import { DeleteCellCommand, RenameCellCommand } from '../core';
import { useDesignStore } from '../store/designStore';
import { createSubcellFromSelection } from './actions';
import { useLayoutStore } from './layoutStore';
import { StdCellThumbnail } from './StdCellThumbnail';

const STD_CELL_NAMES = ['INV', 'NAND2', 'NOR2', 'TGATE'];

export function LayoutPanels() {
  const library = useDesignStore((s) => s.library);
  const tech = useDesignStore((s) => s.tech);
  const activeCellName = useDesignStore((s) => s.activeCellName);
  const setActiveCell = useDesignStore((s) => s.setActiveCell);
  const createCell = useDesignStore((s) => s.createCell);
  const executeCommand = useDesignStore((s) => s.executeCommand);
  const toggleLayerVisible = useDesignStore((s) => s.toggleLayerVisible);
  const toggleLayerSelectable = useDesignStore((s) => s.toggleLayerSelectable);

  const activeLayer = useLayoutStore((s) => s.activeLayer);
  const setActiveLayer = useLayoutStore((s) => s.setActiveLayer);
  const placingCellName = useLayoutStore((s) => s.placingCellName);
  const setPlacingCellName = useLayoutStore((s) => s.setPlacingCellName);
  const selectedItems = useLayoutStore((s) => s.selectedItems);
  const resetHierarchy = useLayoutStore((s) => s.resetHierarchy);

  const [newCellName, setNewCellName] = useState('');
  const [panelTab, setPanelTab] = useState<'layers' | 'cells' | 'stdcells'>('layers');

  const handleRenameCell = (oldName: string) => {
    const next = window.prompt(`Rename cell "${oldName}" to:`, oldName);
    if (next && next.trim() && next.trim() !== oldName) {
      executeCommand(new RenameCellCommand(oldName, next.trim()));
      if (activeCellName === oldName) {
        setActiveCell(next.trim());
      }
    }
  };

  const handleCreateSubcell = () => {
    const name = window.prompt('New subcell name from selection:', 'SUBCELL_1');
    if (!name || !name.trim()) return;
    try {
      createSubcellFromSelection(name.trim());
    } catch (err) {
      window.alert(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <aside className="flex h-full flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="grid grid-cols-3 border-b border-slate-200 text-xs font-medium dark:border-slate-800">
        {(['layers', 'cells', 'stdcells'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => {
              setPanelTab(tab);
            }}
            className={`py-2 capitalize transition ${
              panelTab === tab
                ? 'border-b-2 border-blue-500 text-blue-600 dark:text-blue-400'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            {tab === 'stdcells' ? 'Std Cells' : tab}
          </button>
        ))}
      </div>

      {panelTab === 'layers' && (
        <div className="flex-1 space-y-1 overflow-y-auto p-2">
          {tech.layerOrder.map((layerId) => {
            const layer = tech.layers[layerId];
            const isActive = activeLayer === layerId;
            return (
              <div
                key={layerId}
                className={`flex items-center justify-between rounded-md px-2 py-1 text-xs ${
                  isActive
                    ? 'bg-blue-600/20 ring-1 ring-blue-500/60'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-800/60'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setActiveLayer(layerId);
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <span
                    className="h-3.5 w-3.5 shrink-0 rounded-sm border border-white/25"
                    style={{ backgroundColor: layer.color }}
                  />
                  <span className="truncate font-medium">{layer.name}</span>
                  <span className="font-mono text-[10px] text-slate-400">{layer.shortName}</span>
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      toggleLayerVisible(layerId);
                    }}
                    title={layer.visible ? 'Hide layer' : 'Show layer'}
                    aria-label={`Toggle ${layer.name} visibility`}
                    className="rounded p-1 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700"
                  >
                    {layer.visible ? (
                      <Eye className="h-3.5 w-3.5" />
                    ) : (
                      <EyeOff className="h-3.5 w-3.5 opacity-40" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      toggleLayerSelectable(layerId);
                    }}
                    title={layer.selectable ? 'Lock layer' : 'Unlock layer'}
                    aria-label={`Toggle ${layer.name} selectability`}
                    className="rounded p-1 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700"
                  >
                    {layer.selectable ? (
                      <Unlock className="h-3.5 w-3.5" />
                    ) : (
                      <Lock className="h-3.5 w-3.5 text-amber-500" />
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {panelTab === 'cells' && (
        <div className="flex flex-1 flex-col gap-2 overflow-y-auto p-3">
          <div className="flex gap-1.5">
            <input
              type="text"
              value={newCellName}
              onChange={(e) => {
                setNewCellName(e.target.value);
              }}
              placeholder="New cell..."
              aria-label="New cell name"
              className="min-w-0 flex-1 rounded border border-slate-300 bg-transparent px-2 py-1 text-xs dark:border-slate-700"
            />
            <button
              type="button"
              onClick={() => {
                if (!newCellName.trim()) return;
                createCell(newCellName.trim());
                setNewCellName('');
                resetHierarchy();
              }}
              className="inline-flex items-center gap-1 rounded bg-blue-600 px-2 py-1 text-xs text-white hover:bg-blue-500"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
            </button>
          </div>

          {selectedItems.some((i) => i.kind === 'shape') && (
            <button
              type="button"
              onClick={handleCreateSubcell}
              className="inline-flex items-center justify-center gap-1.5 rounded border border-blue-500/40 bg-blue-500/10 px-2 py-1.5 text-xs font-medium text-blue-600 dark:text-blue-300"
            >
              <PlusSquare className="h-3.5 w-3.5" />
              Create Subcell from Selection
            </button>
          )}

          <ul className="divide-y divide-slate-200 rounded border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
            {Object.values(library.cells).map((c) => (
              <li key={c.name} className="flex items-center justify-between px-2 py-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    resetHierarchy();
                    setActiveCell(c.name);
                  }}
                  onDoubleClick={() => {
                    handleRenameCell(c.name);
                  }}
                  className={`truncate font-mono ${
                    c.name === activeCellName ? 'font-bold text-blue-500' : ''
                  }`}
                >
                  {c.name}
                </button>
                <div className="flex items-center gap-1">
                  {c.name !== activeCellName && (
                    <button
                      type="button"
                      onClick={() => {
                        setPlacingCellName(placingCellName === c.name ? null : c.name);
                      }}
                      className={`rounded px-1.5 py-0.5 text-[10px] ${
                        placingCellName === c.name
                          ? 'bg-sky-600 text-white'
                          : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {placingCellName === c.name ? 'Placing...' : 'Place'}
                    </button>
                  )}
                  {c.name !== library.topCellName && (
                    <button
                      type="button"
                      onClick={() => {
                        executeCommand(new DeleteCellCommand(c.name));
                      }}
                      title="Delete unused cell"
                      aria-label={`Delete ${c.name}`}
                      className="rounded p-1 text-slate-400 hover:text-red-500"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {panelTab === 'stdcells' && (
        <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Click <strong>Place</strong> then click on canvas (with ghost preview) to instantiate.
          </p>
          {STD_CELL_NAMES.map((name) => {
            const std = library.cells[name];
            if (!std) return null;
            return (
              <div
                key={name}
                className="rounded-lg border border-slate-200 p-2 dark:border-slate-800"
              >
                <StdCellThumbnail cell={std} tech={tech} />
                <div className="mt-2 flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold">{name}</span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        resetHierarchy();
                        setActiveCell(name);
                      }}
                      className="rounded border border-slate-300 px-2 py-0.5 text-[11px] dark:border-slate-700"
                    >
                      Open
                    </button>
                    {name !== activeCellName && (
                      <button
                        type="button"
                        onClick={() => {
                          setPlacingCellName(placingCellName === name ? null : name);
                        }}
                        className="rounded bg-blue-600 px-2 py-0.5 text-[11px] text-white"
                      >
                        Place
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </aside>
  );
}
