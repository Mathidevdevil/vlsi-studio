import { useState } from 'react';
import { X } from 'lucide-react';
import { arrayDuplicateSelection, moveSelectionBy } from './actions';
import { useLayoutStore } from './layoutStore';

const SHORTCUTS: ReadonlyArray<readonly [string, string]> = [
  ['S / V', 'Select / Move / Box-Select tool'],
  ['D', 'Draw Rectangle'],
  ['W', 'Draw Orthogonal Wire'],
  ['O', 'Place Via / Contact with auto enclosure'],
  ['E', 'Erase shape'],
  ['C', 'Cut rectangle horizontally or vertically'],
  ['L / T', 'Place Label or Port'],
  ['P', 'Probe electrical net'],
  ['R / K', 'Measure with Ruler'],
  ['M', 'Merge selected same-layer shapes'],
  ['Z', 'Toggle Zen Mode (Esc to exit)'],
  ['F', 'Fit cell to view'],
  ['0-9, Q-B', 'Switch active PDK layer by hotkey'],
  ['Space + Drag / Middle Drag', 'Pan canvas'],
  ['Scroll Wheel', 'Zoom at cursor'],
  ['Ctrl+Z / Ctrl+Y', 'Undo / Redo'],
  ['Ctrl+C / X / V / D', 'Copy / Cut / Paste / Duplicate'],
  ['Delete / Backspace', 'Delete selection'],
  ['Double-Click Instance', 'Descend into subcell'],
  ['Esc', 'Cancel active draw / exit Zen Mode'],
];

export function LayoutDialogs() {
  const showShortcutsModal = useLayoutStore((s) => s.showShortcutsModal);
  const showArrayModal = useLayoutStore((s) => s.showArrayModal);
  const showNumericMoveModal = useLayoutStore((s) => s.showNumericMoveModal);
  const setShowShortcutsModal = useLayoutStore((s) => s.setShowShortcutsModal);
  const setShowArrayModal = useLayoutStore((s) => s.setShowArrayModal);
  const setShowNumericMoveModal = useLayoutStore((s) => s.setShowNumericMoveModal);

  const [rows, setRows] = useState(2);
  const [cols, setCols] = useState(3);
  const [rowPitch, setRowPitch] = useState(1000);
  const [colPitch, setColPitch] = useState(1000);
  const [dx, setDx] = useState(180);
  const [dy, setDy] = useState(0);

  return (
    <>
      {showShortcutsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-700 bg-slate-900 p-5 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-sm font-semibold">Layout Editor Keyboard Shortcuts</h2>
              <button
                type="button"
                onClick={() => {
                  setShowShortcutsModal(false);
                }}
                aria-label="Close shortcuts"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 max-h-80 divide-y divide-slate-800 overflow-y-auto text-xs">
              {SHORTCUTS.map(([key, desc]) => (
                <div key={key} className="flex items-center justify-between gap-4 py-2">
                  <kbd className="rounded bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-blue-300">
                    {key}
                  </kbd>
                  <span className="text-right text-slate-300">{desc}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {showArrayModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-xl border border-slate-700 bg-slate-900 p-5 text-xs text-slate-100 shadow-2xl">
            <h2 className="text-sm font-semibold">Array Duplicate Selection</h2>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <label>
                Rows
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={rows}
                  onChange={(e) => {
                    setRows(Number(e.target.value));
                  }}
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1"
                />
              </label>
              <label>
                Cols
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={cols}
                  onChange={(e) => {
                    setCols(Number(e.target.value));
                  }}
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1"
                />
              </label>
              <label>
                Row Pitch (nm)
                <input
                  type="number"
                  step={10}
                  value={rowPitch}
                  onChange={(e) => {
                    setRowPitch(Number(e.target.value));
                  }}
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1"
                />
              </label>
              <label>
                Col Pitch (nm)
                <input
                  type="number"
                  step={10}
                  value={colPitch}
                  onChange={(e) => {
                    setColPitch(Number(e.target.value));
                  }}
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1"
                />
              </label>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowArrayModal(false);
                }}
                className="rounded border border-slate-700 px-3 py-1"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  arrayDuplicateSelection(rows, cols, rowPitch, colPitch);
                  setShowArrayModal(false);
                }}
                className="rounded bg-blue-600 px-3 py-1 text-white"
              >
                Create Array
              </button>
            </div>
          </div>
        </div>
      )}

      {showNumericMoveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-xs rounded-xl border border-slate-700 bg-slate-900 p-5 text-xs text-slate-100 shadow-2xl">
            <h2 className="text-sm font-semibold">Numeric Move (nm)</h2>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <label>
                Delta X (nm)
                <input
                  type="number"
                  step={10}
                  value={dx}
                  onChange={(e) => {
                    setDx(Number(e.target.value));
                  }}
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1"
                />
              </label>
              <label>
                Delta Y (nm)
                <input
                  type="number"
                  step={10}
                  value={dy}
                  onChange={(e) => {
                    setDy(Number(e.target.value));
                  }}
                  className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1"
                />
              </label>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowNumericMoveModal(false);
                }}
                className="rounded border border-slate-700 px-3 py-1"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  moveSelectionBy(dx, dy);
                  setShowNumericMoveModal(false);
                }}
                className="rounded bg-blue-600 px-3 py-1 text-white"
              >
                Move
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
