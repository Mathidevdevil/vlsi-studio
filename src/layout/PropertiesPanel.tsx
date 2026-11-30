import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { UpdateShapeCommand, makeRect, type LayerId } from '../core';
import { useDesignStore } from '../store/designStore';
import { deleteSelection } from './actions';
import { EditToolbarGrid } from './EditToolbarGrid';
import { useLayoutStore } from './layoutStore';

export function PropertiesPanel() {
  const library = useDesignStore((s) => s.library);
  const tech = useDesignStore((s) => s.tech);
  const activeCellName = useDesignStore((s) => s.activeCellName);
  const executeCommand = useDesignStore((s) => s.executeCommand);

  const selectedItems = useLayoutStore((s) => s.selectedItems);
  const maxHierarchyDepth = useLayoutStore((s) => s.maxHierarchyDepth);
  const setMaxHierarchyDepth = useLayoutStore((s) => s.setMaxHierarchyDepth);

  const cell = library.cells[activeCellName];
  const firstShapeItem = selectedItems.find((i) => i.kind === 'shape');
  const selectedShape =
    firstShapeItem && cell ? cell.shapes.find((s) => s.id === firstShapeItem.id) : undefined;
  const firstInstItem = selectedItems.find((i) => i.kind === 'instance');
  const selectedInst =
    firstInstItem && cell ? cell.instances.find((i) => i.id === firstInstItem.id) : undefined;

  const [netDraft, setNetDraft] = useState<string | null>(null);

  const applyRectUpdate = (field: 'x' | 'y' | 'w' | 'h', val: number) => {
    if (!cell || !selectedShape || selectedShape.kind !== 'rect' || !Number.isFinite(val)) return;
    const r = selectedShape.rect;
    const x1 = field === 'x' ? Math.round(val) : r.x1;
    const y1 = field === 'y' ? Math.round(val) : r.y1;
    const w = field === 'w' ? Math.max(10, Math.round(val)) : r.x2 - r.x1;
    const h = field === 'h' ? Math.max(10, Math.round(val)) : r.y2 - r.y1;
    executeCommand(
      new UpdateShapeCommand(
        cell.name,
        selectedShape.id,
        { ...selectedShape, rect: makeRect(x1, y1, x1 + w, y1 + h) },
        'Edit dimensions',
      ),
    );
  };

  return (
    <div className="flex flex-col gap-3 p-3">
      <EditToolbarGrid />

      <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
        <div className="flex items-center justify-between">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Properties ({selectedItems.length} selected)
          </h3>
          {selectedItems.length > 0 && (
            <button
              type="button"
              onClick={deleteSelection}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-red-500 hover:bg-red-500/10"
            >
              <Trash2 className="h-3 w-3" />
              Delete
            </button>
          )}
        </div>

        {selectedShape && cell && (
          <div className="mt-2 space-y-2 text-xs">
            <label className="block">
              <span className="text-slate-500 dark:text-slate-400">Layer</span>
              <select
                value={selectedShape.layer}
                onChange={(e) => {
                  executeCommand(
                    new UpdateShapeCommand(
                      cell.name,
                      selectedShape.id,
                      { ...selectedShape, layer: e.target.value as LayerId },
                      'Change layer',
                    ),
                  );
                }}
                className="mt-1 w-full rounded border border-slate-300 bg-transparent px-2 py-1 dark:border-slate-700 dark:bg-slate-950"
              >
                {tech.layerOrder.map((lid) => (
                  <option key={lid} value={lid}>
                    {tech.layers[lid].name}
                  </option>
                ))}
              </select>
            </label>

            {selectedShape.kind === 'rect' && (
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['x', 'X (nm)', selectedShape.rect.x1],
                    ['y', 'Y (nm)', selectedShape.rect.y1],
                    ['w', 'W (nm)', selectedShape.rect.x2 - selectedShape.rect.x1],
                    ['h', 'H (nm)', selectedShape.rect.y2 - selectedShape.rect.y1],
                  ] as const
                ).map(([field, label, value]) => (
                  <label key={field} className="block">
                    <span className="text-slate-500 dark:text-slate-400">{label}</span>
                    <input
                      type="number"
                      step={tech.gridDbu}
                      value={value}
                      onChange={(e) => {
                        applyRectUpdate(field, Number(e.target.value));
                      }}
                      className="mt-1 w-full rounded border border-slate-300 bg-transparent px-2 py-1 font-mono dark:border-slate-700"
                    />
                  </label>
                ))}
              </div>
            )}

            <label className="block">
              <span className="text-slate-500 dark:text-slate-400">Net Name</span>
              <div className="mt-1 flex gap-1">
                <input
                  type="text"
                  value={netDraft ?? selectedShape.netName ?? ''}
                  onChange={(e) => {
                    setNetDraft(e.target.value);
                  }}
                  placeholder="Optional net"
                  className="min-w-0 flex-1 rounded border border-slate-300 bg-transparent px-2 py-1 font-mono dark:border-slate-700"
                />
                <button
                  type="button"
                  onClick={() => {
                    const nextNet = (netDraft ?? selectedShape.netName ?? '').trim();
                    const updated = nextNet
                      ? { ...selectedShape, netName: nextNet }
                      : (() => {
                          const clone = { ...selectedShape };
                          delete (clone as { netName?: string }).netName;
                          return clone;
                        })();
                    executeCommand(
                      new UpdateShapeCommand(cell.name, selectedShape.id, updated, 'Set net name'),
                    );
                    setNetDraft(null);
                  }}
                  className="rounded bg-blue-600 px-2 py-1 text-white"
                >
                  Set
                </button>
              </div>
            </label>
          </div>
        )}

        {selectedInst && (
          <div className="mt-2 space-y-1 rounded border border-slate-200 p-2 text-xs dark:border-slate-800">
            <div className="font-mono font-semibold">{selectedInst.id}</div>
            <div>Cell: {selectedInst.cellName}</div>
            <div>
              Origin: ({selectedInst.transform.dx}, {selectedInst.transform.dy}) nm
            </div>
            <div>
              Rot: {selectedInst.transform.rotation}° | MirrorX:{' '}
              {selectedInst.transform.mirrorX ? 'Yes' : 'No'}
            </div>
            <p className="text-[11px] text-slate-500">
              Double-click instance on canvas to descend.
            </p>
          </div>
        )}

        {!selectedShape && !selectedInst && (
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Select a shape or instance to inspect and edit its properties.
          </p>
        )}
      </div>

      <div className="border-t border-slate-200 pt-3 text-xs dark:border-slate-800">
        <label className="flex items-center justify-between">
          <span className="text-slate-500 dark:text-slate-400">Hierarchy Depth</span>
          <input
            type="number"
            min={0}
            max={16}
            value={maxHierarchyDepth}
            onChange={(e) => {
              setMaxHierarchyDepth(Number(e.target.value));
            }}
            className="w-16 rounded border border-slate-300 bg-transparent px-2 py-0.5 font-mono dark:border-slate-700"
          />
        </label>
      </div>
    </div>
  );
}
