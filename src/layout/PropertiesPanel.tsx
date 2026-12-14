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

      <div className="border-t border-[var(--vlsi-border)] pt-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-[10px] font-semibold uppercase tracking-wider opacity-60">
            Properties ({selectedItems.length})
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
                className="eda-input mt-1 h-7 w-full rounded border px-2 text-[11px] focus:outline-none"
              >
                {tech.layerOrder.map((lid) => (
                  <option key={lid} value={lid}>
                    {tech.layers[lid].name}
                  </option>
                ))}
              </select>
            </label>

            {selectedShape.kind === 'rect' && (
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    ['x', 'X (nm)', selectedShape.rect.x1],
                    ['y', 'Y (nm)', selectedShape.rect.y1],
                    ['w', 'W (nm)', selectedShape.rect.x2 - selectedShape.rect.x1],
                    ['h', 'H (nm)', selectedShape.rect.y2 - selectedShape.rect.y1],
                  ] as const
                ).map(([field, label, value]) => (
                  <label key={field} className="block">
                    <span className="text-[10px] opacity-60">{label}</span>
                    <input
                      type="number"
                      step={tech.gridDbu}
                      value={value}
                      onChange={(e) => {
                        applyRectUpdate(field, Number(e.target.value));
                      }}
                      className="eda-input mt-0.5 h-6 w-full rounded border px-1.5 font-mono text-[11px] focus:outline-none"
                    />
                  </label>
                ))}
              </div>
            )}

            <label className="block">
              <span className="text-[10px] opacity-60">Net Name</span>
              <div className="mt-0.5 flex gap-1">
                <input
                  type="text"
                  value={netDraft ?? selectedShape.netName ?? ''}
                  onChange={(e) => {
                    setNetDraft(e.target.value);
                  }}
                  placeholder="Optional net"
                  className="eda-input h-6 min-w-0 flex-1 rounded border px-1.5 font-mono text-[11px] focus:outline-none"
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
                  className="eda-active-chip h-6 rounded border px-2 text-[11px] font-medium hover:brightness-110"
                >
                  Set
                </button>
              </div>
            </label>
          </div>
        )}

        {selectedInst && (
          <div className="eda-surface mt-2 space-y-1 rounded border p-2 text-xs">
            <div className="font-mono font-semibold">{selectedInst.id}</div>
            <div>Cell: {selectedInst.cellName}</div>
            <div className="font-mono text-[11px]">
              Origin: ({selectedInst.transform.dx}, {selectedInst.transform.dy}) nm
            </div>
            <div className="font-mono text-[11px]">
              Rot: {selectedInst.transform.rotation}° · MirrorX:{' '}
              {selectedInst.transform.mirrorX ? 'Yes' : 'No'}
            </div>
            <p className="text-[10px] opacity-65">Double-click instance on canvas to descend.</p>
          </div>
        )}

        {!selectedShape && !selectedInst && (
          <p className="mt-2 text-[11px] opacity-55">
            Select a shape or instance to inspect and edit its properties.
          </p>
        )}
      </div>

      <div className="border-t border-[var(--vlsi-border)] pt-2.5 text-xs">
        <label className="flex items-center justify-between">
          <span className="text-[11px] opacity-65">Hierarchy Depth</span>
          <input
            type="number"
            min={0}
            max={16}
            value={maxHierarchyDepth}
            onChange={(e) => {
              setMaxHierarchyDepth(Number(e.target.value));
            }}
            className="eda-input h-6 w-14 rounded border px-1.5 font-mono text-[11px] focus:outline-none"
          />
        </label>
      </div>
    </div>
  );
}
