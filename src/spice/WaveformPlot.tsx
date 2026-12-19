import { useEffect, useMemo, useRef, useState } from 'react';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import { Download, Image as ImageIcon } from 'lucide-react';
import { useDesignStore } from '../store/designStore';
import type { SimulationResult } from './types';

const TRACE_COLORS = ['#38bdf8', '#f472b6', '#34d399', '#fbbf24', '#a78bfa', '#fb7185', '#22d3ee'];

interface WaveformPlotProps {
  readonly result: SimulationResult;
}

export function WaveformPlot({ result }: WaveformPlotProps) {
  const theme = useDesignStore((s) => s.theme);
  const hostRef = useRef<HTMLDivElement>(null);
  const plotRef = useRef<uPlot | null>(null);

  const [visibleTraces, setVisibleTraces] = useState<ReadonlySet<string>>(
    () => new Set(result.traces.slice(0, 4).map((t) => t.name)),
  );
  const [bodeMode, setBodeMode] = useState<'db' | 'mag' | 'phase'>('db');
  const [logX, setLogX] = useState(result.analysisKind === 'ac' || result.analysisKind === 'noise');
  const [logY, setLogY] = useState(result.analysisKind === 'noise');
  const [cursorAIdx, setCursorAIdx] = useState<number>(0);
  const [cursorBIdx, setCursorBIdx] = useState<number>(Math.max(0, result.xValues.length - 1));

  useEffect(() => {
    setVisibleTraces(new Set(result.traces.slice(0, 4).map((t) => t.name)));
    setLogX(result.analysisKind === 'ac' || result.analysisKind === 'noise');
    setLogY(result.analysisKind === 'noise');
    setCursorAIdx(0);
    setCursorBIdx(Math.max(0, result.xValues.length - 1));
  }, [result]);

  const activeTraces = useMemo(
    () => result.traces.filter((t) => visibleTraces.has(t.name)),
    [result.traces, visibleTraces],
  );

  const dataMatrix = useMemo<uPlot.AlignedData>(() => {
    const xs = [...result.xValues];
    const ys = activeTraces.map((tr) => {
      if (result.analysisKind === 'ac') {
        if (bodeMode === 'phase') return [...(tr.phaseDeg ?? tr.values)];
        if (bodeMode === 'db') return tr.values.map((v) => 20 * Math.log10(Math.max(1e-15, v)));
      }
      return [...tr.values];
    });
    return [xs, ...ys];
  }, [activeTraces, bodeMode, result.analysisKind, result.xValues]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || result.xValues.length < 2) return;

    const isDark = theme === 'dark';
    const textColor = isDark ? '#cbd5e1' : '#334155';
    const gridColor = isDark ? 'rgba(148,163,184,0.14)' : 'rgba(100,116,139,0.18)';

    const xScale: uPlot.Scale = { time: false };
    const yScale: uPlot.Scale = {};
    if (logX) Object.assign(xScale, { distr: 3 });
    if (logY) Object.assign(yScale, { distr: 3 });

    const opts: uPlot.Options = {
      width: Math.max(320, host.clientWidth),
      height: 300,
      scales: {
        x: xScale,
        y: yScale,
      },
      axes: [
        {
          stroke: textColor,
          grid: { stroke: gridColor },
          label: `${result.xLabel} (${result.xUnit})`,
        },
        {
          stroke: textColor,
          grid: { stroke: gridColor },
          label:
            result.analysisKind === 'ac'
              ? bodeMode === 'db'
                ? 'Mag (dB)'
                : bodeMode === 'phase'
                  ? 'Phase (deg)'
                  : 'Mag (V)'
              : result.analysisKind === 'noise'
                ? 'V/√Hz'
                : 'Voltage / Current',
        },
      ],
      series: [
        { label: result.xLabel },
        ...activeTraces.map((tr, i) => ({
          label: tr.name,
          stroke: TRACE_COLORS[i % TRACE_COLORS.length],
          width: 2,
        })),
      ],
      cursor: { drag: { x: true, y: true, setScale: true } },
    };

    const u = new uPlot(opts, dataMatrix, host);
    plotRef.current = u;
    const ro = new ResizeObserver(() => {
      if (host.clientWidth > 100) u.setSize({ width: host.clientWidth, height: 300 });
    });
    ro.observe(host);
    return () => {
      ro.disconnect();
      u.destroy();
      plotRef.current = null;
    };
  }, [
    activeTraces,
    bodeMode,
    dataMatrix,
    logX,
    logY,
    result.analysisKind,
    result.xLabel,
    result.xUnit,
    result.xValues.length,
    theme,
  ]);

  const exportCsv = () => {
    const header = [result.xLabel, ...activeTraces.map((t) => t.name)].join(',');
    const rows = result.xValues.map((x, idx) =>
      [x, ...activeTraces.map((t) => t.values[idx] ?? '')].join(','),
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${result.title.replace(/\s+/g, '_')}_waveforms.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportPng = () => {
    const canvas = hostRef.current?.querySelector('canvas');
    if (!canvas) return;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `${result.title.replace(/\s+/g, '_')}_plot.png`;
    a.click();
  };

  const primaryTrace = activeTraces[0];
  const xa = result.xValues[cursorAIdx] ?? 0;
  const xb = result.xValues[cursorBIdx] ?? 0;
  const ya = primaryTrace?.values[cursorAIdx] ?? 0;
  const yb = primaryTrace?.values[cursorBIdx] ?? 0;

  return (
    <div className="eda-card space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap gap-1.5">
          {result.traces.map((tr, i) => {
            const on = visibleTraces.has(tr.name);
            return (
              <button
                key={tr.name}
                type="button"
                onClick={() => {
                  setVisibleTraces((prev) => {
                    const next = new Set(prev);
                    if (next.has(tr.name)) next.delete(tr.name);
                    else next.add(tr.name);
                    return next;
                  });
                }}
                className={`inline-flex items-center gap-1.5 rounded-[2px] border px-2 py-0.5 font-mono text-[11px] ${
                  on ? 'eda-active-chip font-medium' : 'eda-input eda-muted eda-hover'
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: TRACE_COLORS[i % TRACE_COLORS.length] }}
                />
                {tr.name}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {result.analysisKind === 'ac' && (
            <select
              value={bodeMode}
              onChange={(e) => {
                setBodeMode(e.target.value as 'db' | 'mag' | 'phase');
              }}
              aria-label="AC Bode Mode"
              className="eda-input rounded-[2px] border px-2 py-0.5 text-[11px]"
            >
              <option value="db" className="bg-[var(--vlsi-surface)]">
                Bode dB
              </option>
              <option value="phase" className="bg-[var(--vlsi-surface)]">
                Phase (deg)
              </option>
              <option value="mag" className="bg-[var(--vlsi-surface)]">
                Linear Mag
              </option>
            </select>
          )}
          <button
            type="button"
            onClick={() => {
              setLogX((v) => !v);
            }}
            className={`rounded-[2px] border px-2 py-0.5 text-[11px] ${logX ? 'eda-active-chip font-medium' : 'eda-input eda-hover'}`}
          >
            Log X
          </button>
          <button
            type="button"
            onClick={() => {
              setLogY((v) => !v);
            }}
            className={`rounded-[2px] border px-2 py-0.5 text-[11px] ${logY ? 'eda-active-chip font-medium' : 'eda-input eda-hover'}`}
          >
            Log Y
          </button>
          <button
            type="button"
            onClick={exportCsv}
            className="eda-input eda-hover inline-flex items-center gap-1 rounded-[2px] border px-2 py-0.5 text-[11px]"
          >
            <Download className="h-3 w-3" />
            CSV
          </button>
          <button
            type="button"
            onClick={exportPng}
            className="eda-input eda-hover inline-flex items-center gap-1 rounded-[2px] border px-2 py-0.5 text-[11px]"
          >
            <ImageIcon className="h-3 w-3" />
            PNG
          </button>
        </div>
      </div>

      <div ref={hostRef} className="w-full overflow-hidden" />

      {result.xValues.length >= 2 && (
        <div className="eda-input grid gap-2 rounded-[2px] border p-2 font-mono text-[11px] sm:grid-cols-3">
          <label className="flex items-center gap-2">
            C1:
            <input
              type="range"
              min={0}
              max={result.xValues.length - 1}
              value={cursorAIdx}
              onChange={(e) => {
                setCursorAIdx(Number(e.target.value));
              }}
              className="flex-1 accent-sky-400"
            />
            <span>
              ({xa.toExponential(2)}, {ya.toExponential(2)})
            </span>
          </label>
          <label className="flex items-center gap-2">
            C2:
            <input
              type="range"
              min={0}
              max={result.xValues.length - 1}
              value={cursorBIdx}
              onChange={(e) => {
                setCursorBIdx(Number(e.target.value));
              }}
              className="flex-1 accent-sky-400"
            />
            <span>
              ({xb.toExponential(2)}, {yb.toExponential(2)})
            </span>
          </label>
          <div className="flex items-center justify-end gap-3 text-sky-400">
            <span>Δx = {(xb - xa).toExponential(3)}</span>
            <span>Δy = {(yb - ya).toExponential(3)}</span>
          </div>
        </div>
      )}
    </div>
  );
}
