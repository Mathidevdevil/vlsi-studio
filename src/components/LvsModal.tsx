import { useEffect } from 'react';
import { CheckCircle2, ShieldAlert, X } from 'lucide-react';
import type { LvsReport } from '../lvs';
import { useLayoutStore } from '../layout/layoutStore';

interface LvsModalProps {
  readonly result: LvsReport | null;
  readonly mosCount: number;
  readonly netCount: number;
}

export function LvsModal({ result, mosCount, netCount }: LvsModalProps) {
  const show = useLayoutStore((s) => s.showLvsModal);
  const setShow = useLayoutStore((s) => s.setShowLvsModal);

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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="LVS Comparison Report"
    >
      <div className="eda-elevated w-full max-w-lg rounded-[3px] border p-3.5 text-xs">
        <div className="mb-3 flex items-center justify-between border-b border-[var(--vlsi-border)] pb-2.5">
          <div className="flex items-center gap-2 font-semibold">
            {result?.status === 'MATCH' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            ) : (
              <ShieldAlert className="h-4 w-4 text-amber-400" />
            )}
            Layout vs. Schematic (LVS) Report
          </div>
          <button
            type="button"
            onClick={() => {
              setShow(false);
            }}
            aria-label="Close LVS report"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!result ? (
          <div className="rounded bg-slate-500/10 p-3 text-slate-300">
            Both Layout (currently {mosCount} MOS, {netCount} nets) and Schematic need devices to
            run an LVS comparison. Load a template (e.g. INV_X1) or run RTL-to-GDS to compare both.
          </div>
        ) : (
          <div className="space-y-3">
            <div
              className={`rounded-[2px] border p-2.5 font-medium ${
                result.status === 'MATCH'
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
              }`}
            >
              Status: {result.status} — Layout ({result.layoutCounts.devices} MOS /{' '}
              {result.layoutCounts.nets} nets) vs Schematic ({result.schematicCounts.devices} MOS /{' '}
              {result.schematicCounts.nets} nets)
            </div>

            {result.mismatches.length > 0 && (
              <div className="max-h-48 space-y-1.5 overflow-y-auto">
                {result.mismatches.map((m, i) => (
                  <div
                    key={`${m.kind}_${i}`}
                    className="eda-panel rounded border p-2 font-mono text-[11px]"
                  >
                    <span className="font-semibold text-amber-400">[{m.kind}]</span> {m.message}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
