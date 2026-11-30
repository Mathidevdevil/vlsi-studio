import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Eraser, Play, SlidersHorizontal } from 'lucide-react';
import { useLayoutStore, zoomViewportToRect } from '../layout/layoutStore';
import { useDesignStore } from '../store/designStore';
import { runDrcAsync } from '../workers/drcClient';
import { RuleDeckModal } from './RuleDeckModal';
import type { DrcProgress, DrcResult, DrcViolation } from './types';

export function DrcPanel() {
  const library = useDesignStore((s) => s.library);
  const tech = useDesignStore((s) => s.tech);
  const activeCellName = useDesignStore((s) => s.activeCellName);
  const setDrcMarkers = useLayoutStore((s) => s.setDrcMarkers);
  const setViewport = useLayoutStore((s) => s.setViewport);

  const [running, setRunning] = useState(false);
  const [liveDrc, setLiveDrc] = useState(false);
  const [progress, setProgress] = useState<DrcProgress | null>(null);
  const [result, setResult] = useState<DrcResult | null>(null);
  const [deckOpen, setDeckOpen] = useState(false);

  const executeDrc = useCallback(async () => {
    setRunning(true);
    try {
      const res = await runDrcAsync(library, activeCellName, tech, (p) => {
        setProgress(p);
      });
      setResult(res);
      setDrcMarkers(
        res.violations.map((v) => ({
          rect: v.bbox,
          color: '#ef4444',
          label: v.ruleId,
        })),
      );
    } finally {
      setRunning(false);
    }
  }, [activeCellName, library, setDrcMarkers, tech]);

  useEffect(() => {
    if (!liveDrc) return;
    const timer = window.setTimeout(() => {
      void executeDrc();
    }, 450);
    return () => {
      window.clearTimeout(timer);
    };
  }, [liveDrc, library, activeCellName, tech, executeDrc]);

  const focusViolation = (v: DrcViolation) => {
    setViewport(zoomViewportToRect(v.bbox));
    setDrcMarkers([{ rect: v.bbox, color: '#facc15', label: v.ruleId }]);
  };

  return (
    <div className="flex flex-col gap-3 p-3 text-xs">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          data-tour="run-drc-btn"
          disabled={running}
          onClick={() => {
            void executeDrc();
          }}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded bg-blue-600 px-3 py-1.5 font-medium text-white hover:bg-blue-500 disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" />
          {running ? 'Checking...' : 'Run DRC'}
        </button>
        <button
          type="button"
          onClick={() => {
            setDrcMarkers([]);
          }}
          title="Clear DRC markers"
          className="rounded border border-slate-300 p-1.5 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          <Eraser className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            setDeckOpen(true);
          }}
          title="View / Edit Rule Deck"
          className="rounded border border-slate-300 p-1.5 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
        </button>
      </div>

      <label className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
        <span>Live DRC (debounced)</span>
        <input
          type="checkbox"
          checked={liveDrc}
          onChange={(e) => {
            setLiveDrc(e.target.checked);
          }}
        />
      </label>

      {running && progress && (
        <div className="space-y-1">
          <div className="flex justify-between text-[11px] text-slate-400">
            <span>{progress.currentRuleId}</span>
            <span>
              {progress.completedRules}/{progress.totalRules}
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded bg-slate-800">
            <div
              className="h-full bg-blue-500 transition-all"
              style={{
                width: `${progress.totalRules > 0 ? (progress.completedRules / progress.totalRules) * 100 : 0}%`,
              }}
            />
          </div>
        </div>
      )}

      {result && (
        <div className="space-y-2">
          <div
            className={`flex items-center gap-2 rounded-lg border p-2 ${
              result.violations.length === 0
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-500'
                : 'border-red-500/40 bg-red-500/10 text-red-400'
            }`}
          >
            {result.violations.length === 0 ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <div>
              <div className="font-semibold">
                {result.violations.length === 0
                  ? 'DRC Clean (0 violations)'
                  : `${result.violations.length} violation(s)`}
              </div>
              <div className="text-[10px] opacity-80">
                {result.checkedShapes} shapes · {result.elapsedMs} ms
              </div>
            </div>
          </div>

          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {Object.entries(result.byRule).map(([ruleId, items]) => (
              <div key={ruleId} className="rounded border border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between bg-slate-100 px-2 py-1 font-mono text-[11px] font-semibold dark:bg-slate-800/70">
                  <span>{ruleId}</span>
                  <span className="rounded bg-red-500/20 px-1.5 text-red-400">{items.length}</span>
                </div>
                <ul className="divide-y divide-slate-200 dark:divide-slate-800">
                  {items.slice(0, 25).map((v) => (
                    <li key={v.id}>
                      <button
                        type="button"
                        onClick={() => {
                          focusViolation(v);
                        }}
                        className="w-full px-2 py-1 text-left text-[11px] hover:bg-blue-500/10"
                      >
                        {v.message}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}

      <RuleDeckModal
        open={deckOpen}
        onClose={() => {
          setDeckOpen(false);
        }}
      />
    </div>
  );
}
