import { useEffect, useState } from 'react';
import { Wand2, X } from 'lucide-react';
import { AddInstanceCommand, CreateCellCommand, IDENTITY_TRANSFORM } from '../core';
import { generateMosPcell } from '../engine/pcell';
import { nextLayoutId } from '../layout/actions';
import { useLayoutStore } from '../layout/layoutStore';
import { fitToBBox } from '../layout/viewport';
import { getCellBoundingBox } from '../core/flatten';
import { sharedFlattenCache, useDesignStore } from '../store/designStore';
import { useToastStore } from '../ui/toastStore';

export function PCellModal() {
  const show = useLayoutStore((s) => s.showPcellModal);
  const setShow = useLayoutStore((s) => s.setShowPcellModal);
  const canvasSize = useLayoutStore((s) => s.canvasSize);
  const setViewport = useLayoutStore((s) => s.setViewport);

  const tech = useDesignStore((s) => s.tech);
  const activeCellName = useDesignStore((s) => s.activeCellName);
  const library = useDesignStore((s) => s.library);
  const executeCommand = useDesignStore((s) => s.executeCommand);
  const beginTransaction = useDesignStore((s) => s.beginTransaction);
  const commitTransaction = useDesignStore((s) => s.commitTransaction);
  const pushToast = useToastStore((s) => s.pushToast);

  const [deviceType, setDeviceType] = useState<'nmos' | 'pmos'>('nmos');
  const [wLambda, setWLambda] = useState(10);
  const [lLambda, setLLambda] = useState(2);
  const [fingers, setFingers] = useState(2);
  const [includeTap, setIncludeTap] = useState(true);

  useEffect(() => {
    if (!show) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShow(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [show, setShow]);

  if (!show) return null;

  const handleGenerate = () => {
    const pcell = generateMosPcell({ deviceType, wLambda, lLambda, fingers, includeTap }, tech);
    beginTransaction(`Generate ${pcell.name}`);
    if (!library.cells[pcell.name]) {
      executeCommand(new CreateCellCommand(pcell));
    }
    executeCommand(
      new AddInstanceCommand(activeCellName, {
        id: nextLayoutId('pc'),
        cellName: pcell.name,
        transform: IDENTITY_TRANSFORM,
      }),
    );
    commitTransaction();
    const bbox = getCellBoundingBox(
      useDesignStore.getState().library,
      activeCellName,
      sharedFlattenCache,
    );
    setViewport(fitToBBox(bbox, canvasSize));
    setShow(false);
    pushToast(`Generated PCell "${pcell.name}" into ${activeCellName}`, 'success');
  };

  const wUm = ((wLambda * tech.lambdaNm) / 1000).toFixed(3);
  const lUm = ((lLambda * tech.lambdaNm) / 1000).toFixed(3);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="PCell Transistor Generator"
    >
      <div className="eda-elevated w-full max-w-md rounded-[3px] border p-3.5 text-xs">
        <div className="mb-3 flex items-center justify-between border-b border-[var(--vlsi-border)] pb-2.5">
          <div className="flex items-center gap-2 font-semibold">
            <Wand2 className="h-4 w-4 text-blue-400" />
            Parametric MOSFET PCell Generator ({tech.name})
          </div>
          <button
            type="button"
            onClick={() => {
              setShow(false);
            }}
            aria-label="Close PCell generator"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="col-span-2 block">
            Device Type
            <select
              value={deviceType}
              onChange={(e) => {
                setDeviceType(e.target.value as 'nmos' | 'pmos');
              }}
              className="eda-panel mt-1 w-full rounded border px-2 py-1.5"
            >
              <option value="nmos">NMOS (Poly over N+ Diff in P-Well)</option>
              <option value="pmos">PMOS (Poly over P+ Diff in N-Well)</option>
            </select>
          </label>

          <label className="block">
            Width W (λ) — {wUm} µm
            <input
              type="number"
              min={4}
              max={100}
              value={wLambda}
              onChange={(e) => {
                setWLambda(Math.max(4, Number(e.target.value)));
              }}
              className="eda-panel mt-1 w-full rounded border px-2 py-1 font-mono"
            />
          </label>

          <label className="block">
            Length L (λ) — {lUm} µm
            <input
              type="number"
              min={2}
              max={40}
              value={lLambda}
              onChange={(e) => {
                setLLambda(Math.max(2, Number(e.target.value)));
              }}
              className="eda-panel mt-1 w-full rounded border px-2 py-1 font-mono"
            />
          </label>

          <label className="block">
            Fingers (nf)
            <input
              type="number"
              min={1}
              max={16}
              value={fingers}
              onChange={(e) => {
                setFingers(Math.max(1, Math.min(16, Number(e.target.value))));
              }}
              className="eda-panel mt-1 w-full rounded border px-2 py-1 font-mono"
            />
          </label>

          <label className="flex items-center gap-2 pt-5">
            <input
              type="checkbox"
              checked={includeTap}
              onChange={(e) => {
                setIncludeTap(e.target.checked);
              }}
            />
            Include Substrate/Well Tap
          </label>
        </div>

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setShow(false);
            }}
            className="rounded border border-slate-500/30 px-3 py-1.5 hover:bg-slate-500/15"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleGenerate}
            className="eda-active-chip rounded-lg border px-3.5 py-1.5 font-semibold transition hover:brightness-110"
          >
            Generate &amp; Insert Instance
          </button>
        </div>
      </div>
    </div>
  );
}
