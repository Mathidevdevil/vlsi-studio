import { useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { DEFAULT_RULES, type DesignRule } from '../core';
import { useDesignStore } from '../store/designStore';

interface RuleDeckModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

export function RuleDeckModal({ open, onClose }: RuleDeckModalProps) {
  const tech = useDesignStore((s) => s.tech);
  const setTechRules = useDesignStore((s) => s.setTechRules);
  const [filter, setFilter] = useState('');

  if (!open) return null;

  const updateRuleValue = (id: string, nextVal: number) => {
    if (!Number.isFinite(nextVal) || nextVal < 0) return;
    const nextRules: DesignRule[] = tech.rules.map((r) =>
      r.id === id ? { ...r, value: Math.round(nextVal) } : r,
    );
    setTechRules(nextRules);
  };

  const filtered = tech.rules.filter(
    (r) =>
      r.id.toLowerCase().includes(filter.toLowerCase()) ||
      r.name.toLowerCase().includes(filter.toLowerCase()) ||
      r.layer.toLowerCase().includes(filter.toLowerCase()),
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-xl border border-slate-700 bg-slate-900 p-5 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-sm font-semibold">Design Rule Deck ({tech.processName})</h2>
            <p className="text-[11px] text-slate-400">
              Values in integer DBU (nm, or nm² for minArea)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setTechRules(DEFAULT_RULES);
              }}
              className="inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-1 text-xs hover:bg-slate-800"
            >
              <RotateCcw className="h-3 w-3" />
              Reset Defaults
            </button>
            <button type="button" onClick={onClose} aria-label="Close rule deck">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <input
          type="text"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
          }}
          placeholder="Filter rules by ID, layer, or name..."
          className="mt-3 rounded border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
        />

        <div className="mt-3 flex-1 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-900 text-[11px] text-slate-400">
              <tr className="border-b border-slate-800">
                <th className="py-1.5 pr-2">Rule ID</th>
                <th className="py-1.5 pr-2">Type</th>
                <th className="py-1.5 pr-2">Layer(s)</th>
                <th className="py-1.5 text-right">Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {filtered.map((r) => (
                <tr key={r.id}>
                  <td className="py-1.5 pr-2 font-mono text-blue-300">{r.id}</td>
                  <td className="py-1.5 pr-2 text-slate-300">{r.type}</td>
                  <td className="py-1.5 pr-2 font-mono text-slate-300">
                    {r.otherLayer ? `${r.layer} / ${r.otherLayer}` : r.layer}
                  </td>
                  <td className="py-1.5 text-right">
                    <input
                      type="number"
                      min={0}
                      step={r.type === 'minArea' ? 100 : 10}
                      value={r.value}
                      onChange={(e) => {
                        updateRuleValue(r.id, Number(e.target.value));
                      }}
                      className="w-24 rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-right font-mono"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
