import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { AddPortCommand, makeRect } from '../core';
import { DrcPanel } from '../drc/DrcPanel';
import { ExtractPanel } from '../extract/ExtractPanel';
import { nextLayoutId } from '../layout/actions';
import { PropertiesPanel } from '../layout/PropertiesPanel';
import { useLayoutStore, type InspectorDockTab } from '../layout/layoutStore';
import { useDesignStore } from '../store/designStore';
import { useToastStore } from '../ui/toastStore';

const DOCK_TABS: ReadonlyArray<{ id: InspectorDockTab; label: string; tour?: string }> = [
  { id: 'props', label: 'Props' },
  { id: 'hier', label: 'Hier' },
  { id: 'ports', label: 'Ports' },
  { id: 'drc', label: 'DRC', tour: 'tab-drc' },
  { id: 'extract', label: 'Net', tour: 'tab-extract' },
  { id: 'view', label: 'View' },
];

export function InspectorDock() {
  const library = useDesignStore((s) => s.library);
  const activeCellName = useDesignStore((s) => s.activeCellName);
  const setActiveCell = useDesignStore((s) => s.setActiveCell);
  const createCell = useDesignStore((s) => s.createCell);
  const executeCommand = useDesignStore((s) => s.executeCommand);

  const rightDockOpen = useLayoutStore((s) => s.rightDockOpen);
  const rightDockWidth = useLayoutStore((s) => s.rightDockWidth);
  const tab = useLayoutStore((s) => s.rightInspectorTab);
  const editInPlace = useLayoutStore((s) => s.editInPlace);
  const showGrid = useLayoutStore((s) => s.showGrid);
  const showNetNames = useLayoutStore((s) => s.showNetNames);
  const showDrcMarkers = useLayoutStore((s) => s.showDrcMarkers);
  const showPinLabels = useLayoutStore((s) => s.showPinLabels);
  const snapStepLambda = useLayoutStore((s) => s.snapStepLambda);
  const showInputDebug = useLayoutStore((s) => s.showInputDebug);
  const activeLayer = useLayoutStore((s) => s.activeLayer);
  const cursorWorld = useLayoutStore((s) => s.cursorWorld);

  const setTab = useLayoutStore((s) => s.setRightInspectorTab);
  const setDockOpen = useLayoutStore((s) => s.setDockOpen);
  const setDockWidth = useLayoutStore((s) => s.setDockWidth);
  const setEditInPlace = useLayoutStore((s) => s.setEditInPlace);
  const toggleOverlayFlag = useLayoutStore((s) => s.toggleOverlayFlag);
  const setSnapStepLambda = useLayoutStore((s) => s.setSnapStepLambda);
  const toggleInputDebug = useLayoutStore((s) => s.toggleInputDebug);
  const pushHierarchy = useLayoutStore((s) => s.pushHierarchy);
  const setPlacingCellName = useLayoutStore((s) => s.setPlacingCellName);
  const pushToast = useToastStore((s) => s.pushToast);

  const [newPortName, setNewPortName] = useState('P0');
  const [newCellName, setNewCellName] = useState('');
  const draggingRef = useRef(false);
  const cell = library.cells[activeCellName];

  if (!rightDockOpen) {
    return (
      <div className="eda-surface flex w-7 shrink-0 flex-col items-center border-l py-2">
        <button
          type="button"
          onClick={() => {
            setDockOpen('right', true);
          }}
          title="Expand Inspector"
          aria-label="Expand Inspector"
          className="rounded p-1 hover:bg-slate-500/20"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <aside
      style={{ width: rightDockWidth }}
      className="eda-panel relative flex shrink-0 flex-col border-l text-xs"
      aria-label="Inspector Dock"
    >
      <div
        role="separator"
        aria-orientation="vertical"
        onPointerDown={(e) => {
          draggingRef.current = true;
          const startX = e.clientX;
          const startW = rightDockWidth;
          const onMove = (ev: PointerEvent) => {
            if (draggingRef.current) setDockWidth('right', startW + (startX - ev.clientX));
          };
          const onUp = () => {
            draggingRef.current = false;
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
          };
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        }}
        className="absolute top-0 left-0 h-full w-1 cursor-col-resize hover:bg-blue-500/60"
      />

      <div className="eda-surface flex h-8 items-center justify-between gap-1 border-b px-2">
        <div className="flex h-full flex-nowrap items-center gap-2 overflow-x-auto">
          {DOCK_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              data-tour={t.tour}
              onClick={() => {
                setTab(t.id);
              }}
              className={`flex h-full shrink-0 items-center border-b-2 px-0.5 text-[11px] font-medium whitespace-nowrap transition ${
                tab === t.id
                  ? 'border-[var(--vlsi-accent)] text-[var(--vlsi-text)]'
                  : 'border-transparent opacity-55 hover:opacity-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => {
            setDockOpen('right', false);
          }}
          title="Collapse Inspector"
          aria-label="Collapse Inspector"
          className="shrink-0 rounded p-0.5 opacity-60 hover:bg-slate-500/15 hover:opacity-100"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === 'props' && <PropertiesPanel />}
        {tab === 'drc' && <DrcPanel />}
        {tab === 'extract' && <ExtractPanel />}

        {tab === 'hier' && cell && (
          <div className="space-y-3 p-3">
            <label className="flex items-center justify-between text-[11px]">
              <span>Edit-in-place instances</span>
              <input
                type="checkbox"
                checked={editInPlace}
                onChange={(e) => {
                  setEditInPlace(e.target.checked);
                }}
              />
            </label>
            <div className="flex gap-1">
              <input
                type="text"
                placeholder="New cell name..."
                value={newCellName}
                onChange={(e) => {
                  setNewCellName(e.target.value);
                }}
                className="eda-input min-w-0 flex-1 rounded-[2px] border px-2 py-1 font-mono text-[11px]"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newCellName.trim()) return;
                  createCell(newCellName);
                  setNewCellName('');
                }}
                className="eda-active-chip rounded-[2px] border px-2 py-1 hover:brightness-110"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="space-y-1">
              <div className="eda-muted text-[10px] font-semibold uppercase tracking-wider">
                Instances ({cell.instances.length})
              </div>
              {cell.instances.map((inst) => (
                <div
                  key={inst.id}
                  className="eda-card flex items-center justify-between px-2.5 py-1.5 font-mono text-[11px]"
                >
                  <span className="truncate">
                    {inst.id} : {inst.cellName}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (!library.cells[inst.cellName]) return;
                      pushHierarchy({ cellName: cell.name, instanceId: inst.id });
                      setActiveCell(inst.cellName);
                    }}
                    className="text-[10px] font-semibold text-sky-400 hover:underline"
                  >
                    Descend
                  </button>
                </div>
              ))}
              {cell.instances.length === 0 && (
                <div className="eda-muted text-[11px]">No subcell instances in {cell.name}.</div>
              )}
            </div>
            <div className="space-y-1 border-t border-[var(--vlsi-border)] pt-2.5">
              <div className="eda-muted text-[10px] font-semibold uppercase tracking-wider">
                Library Cells
              </div>
              {Object.keys(library.cells).map((cname) => (
                <div
                  key={cname}
                  className="flex items-center justify-between text-[11px] font-mono"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveCell(cname);
                    }}
                    className={`truncate hover:underline ${cname === activeCellName ? 'font-bold text-blue-400' : ''}`}
                  >
                    {cname}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPlacingCellName(cname);
                    }}
                    className="rounded border border-slate-500/30 px-1.5 py-0.5 text-[10px]"
                  >
                    Inst
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'ports' && cell && (
          <div className="space-y-3 p-3">
            <div className="flex gap-1">
              <input
                type="text"
                value={newPortName}
                onChange={(e) => {
                  setNewPortName(e.target.value);
                }}
                placeholder="Port name"
                className="eda-surface min-w-0 flex-1 rounded border px-2 py-1 font-mono text-[11px]"
              />
              <button
                type="button"
                onClick={() => {
                  const clean = newPortName.trim();
                  if (!clean) return;
                  executeCommand(
                    new AddPortCommand(cell.name, {
                      id: nextLayoutId('prt'),
                      name: clean,
                      layer: activeLayer,
                      rect: makeRect(
                        cursorWorld.x - 150,
                        cursorWorld.y - 150,
                        cursorWorld.x + 150,
                        cursorWorld.y + 150,
                      ),
                      direction: 'inout',
                    }),
                  );
                  pushToast(`Added port "${clean}" on ${activeLayer}`, 'info');
                }}
                className="inline-flex items-center gap-1 rounded bg-blue-600 px-2 py-1 text-white"
              >
                <Plus className="h-3 w-3" /> Add
              </button>
            </div>
            <div className="space-y-1">
              {cell.ports.map((p) => (
                <div
                  key={p.id}
                  className="eda-surface flex items-center justify-between rounded border px-2 py-1 font-mono text-[11px]"
                >
                  <span>{p.name}</span>
                  <span className="text-[10px] opacity-70">
                    {p.layer} ({p.direction})
                  </span>
                </div>
              ))}
              {cell.ports.length === 0 && (
                <div className="text-[11px] opacity-60">No ports defined yet.</div>
              )}
            </div>
          </div>
        )}

        {tab === 'view' && (
          <div className="space-y-2.5 p-3 text-xs">
            {(
              [
                ['showGrid', 'Grid overlay', showGrid],
                ['showNetNames', 'Shape net names', showNetNames],
                ['showDrcMarkers', 'DRC violation markers', showDrcMarkers],
                ['showPinLabels', 'Pin & port labels', showPinLabels],
              ] as const
            ).map(([key, label, val]) => (
              <label key={key} className="flex items-center justify-between">
                <span>{label}</span>
                <input
                  type="checkbox"
                  checked={val}
                  onChange={() => {
                    toggleOverlayFlag(key);
                  }}
                />
              </label>
            ))}

            <label className="flex items-center justify-between">
              <span>Snap step (λ)</span>
              <select
                value={snapStepLambda}
                onChange={(e) => {
                  setSnapStepLambda(Number(e.target.value));
                }}
                className="eda-surface rounded border px-1.5 py-0.5 font-mono text-[11px]"
              >
                <option value={0.25}>0.25λ</option>
                <option value={0.5}>0.5λ</option>
                <option value={1}>1λ</option>
                <option value={2}>2λ</option>
              </select>
            </label>

            <label className="flex items-center justify-between border-t border-slate-500/20 pt-2">
              <span>Input debug HUD</span>
              <input type="checkbox" checked={showInputDebug} onChange={toggleInputDebug} />
            </label>
          </div>
        )}
      </div>
    </aside>
  );
}
