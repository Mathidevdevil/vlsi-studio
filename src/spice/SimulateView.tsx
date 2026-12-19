import { useEffect, useState } from 'react';
import { Activity, Play } from 'lucide-react';
import { useDesignStore } from '../store/designStore';
import { runSpiceAsync } from '../workers/spiceClient';
import { SPICE_EXAMPLES } from './examples';
import { SpiceEditor } from './SpiceEditor';
import { useSpiceUiStore } from './spiceUiStore';
import type { SimulationProgress } from './types';
import { WaveformPlot } from './WaveformPlot';

export function SimulateView() {
  const simulatorNetlist = useDesignStore((s) => s.simulatorNetlist);
  const setSimulatorNetlist = useDesignStore((s) => s.setSimulatorNetlist);

  const [netlist, setNetlist] = useState<string>(simulatorNetlist || '');
  const shortChannel = useSpiceUiStore((s) => s.shortChannel);
  const setShortChannel = useSpiceUiStore((s) => s.setShortChannel);
  const result = useSpiceUiStore((s) => s.lastResult);
  const setResult = useSpiceUiStore((s) => s.setLastResult);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<SimulationProgress | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (simulatorNetlist) {
      setNetlist(simulatorNetlist);
    }
  }, [simulatorNetlist]);

  const handleRun = async () => {
    setRunning(true);
    setErrorMsg(null);
    setSimulatorNetlist(netlist);
    try {
      const res = await runSpiceAsync(netlist, { shortChannel }, (p) => {
        setProgress(p);
      });
      setResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="grid h-full grid-cols-1 gap-3.5 overflow-y-auto p-3.5 lg:grid-cols-12">
      {/* Left: Netlist Editor */}
      <section className="eda-card flex flex-col gap-3 p-3.5 lg:col-span-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-sky-400" />
            <h2 className="text-[13px] font-semibold tracking-tight">SPICE Netlist</h2>
          </div>

          <select
            aria-label="Load example circuit"
            defaultValue=""
            onChange={(e) => {
              const ex = SPICE_EXAMPLES.find((item) => item.id === e.target.value);
              if (ex) setNetlist(ex.netlist);
            }}
            className="eda-input h-7 rounded-lg border px-2 text-[11px] font-medium"
          >
            <option value="" disabled className="bg-[var(--vlsi-surface)]">
              Load example...
            </option>
            {SPICE_EXAMPLES.map((ex) => (
              <option key={ex.id} value={ex.id} className="bg-[var(--vlsi-surface)]">
                {ex.name}
              </option>
            ))}
          </select>
        </div>

        <div className="min-h-[280px] flex-1">
          <SpiceEditor value={netlist} onChange={setNetlist} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <label className="eda-muted inline-flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={shortChannel}
              onChange={(e) => {
                setShortChannel(e.target.checked);
              }}
            />
            Short-channel velocity saturation
          </label>
          <button
            type="button"
            disabled={running}
            onClick={() => {
              void handleRun();
            }}
            className="eda-active-chip inline-flex items-center gap-1.5 rounded-xl border px-4 py-1.5 font-semibold transition hover:brightness-110 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            {running ? 'Simulating...' : 'Run Simulation'}
          </button>
        </div>

        {running && progress && (
          <div className="text-[11px] text-slate-400">
            Running {progress.stage}: {Math.round(progress.fraction * 100)}%
          </div>
        )}
        {errorMsg && (
          <div className="rounded border border-red-500/40 bg-red-500/10 p-2 text-xs text-red-400">
            {errorMsg}
          </div>
        )}
      </section>

      {/* Right: Waveforms, .OP, .MEAS */}
      <section className="flex flex-col gap-3.5 lg:col-span-7">
        {result ? (
          <>
            <WaveformPlot result={result} />

            <div className="grid gap-3.5 md:grid-cols-2">
              <div className="eda-card p-3.5 text-xs">
                <h3 className="font-semibold tracking-tight">
                  Operating Point (.op) · {result.elapsedMs} ms
                </h3>
                {result.integratedNoiseVrms !== undefined && (
                  <div className="mt-1 font-mono text-amber-400">
                    Integrated Output Noise = {result.integratedNoiseVrms.toExponential(4)} Vrms
                  </div>
                )}
                <div className="mt-2 grid grid-cols-2 gap-1.5 font-mono text-[11px]">
                  {Object.entries(result.opVoltages).map(([node, v]) => (
                    <div
                      key={node}
                      className="eda-input flex justify-between rounded-lg border px-2 py-1"
                    >
                      <span className="eda-muted">V({node})</span>
                      <span>{v.toFixed(4)} V</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="eda-card p-3.5 text-xs">
                <h3 className="font-semibold tracking-tight">Measurements (.meas)</h3>
                {result.measurements.length === 0 ? (
                  <p className="eda-muted mt-2">No .meas statements in netlist.</p>
                ) : (
                  <ul className="mt-2 space-y-1.5 font-mono text-[11px]">
                    {result.measurements.map((m) => (
                      <li
                        key={m.name}
                        className="eda-input flex justify-between rounded-lg border px-2 py-1"
                      >
                        <span className="eda-muted">{m.name}</span>
                        <span>{m.value !== null ? m.value.toExponential(4) : m.detail}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="eda-card eda-muted flex h-full min-h-[300px] items-center justify-center border-dashed p-8 text-center text-sm">
            Select an example circuit or paste an extracted SPICE netlist, then click{' '}
            <strong className="mx-1 text-[var(--vlsi-text)]">Run Simulation</strong>.
          </div>
        )}
      </section>
    </div>
  );
}
