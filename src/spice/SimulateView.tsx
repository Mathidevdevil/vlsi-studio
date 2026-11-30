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

  const [netlist, setNetlist] = useState<string>(
    simulatorNetlist || SPICE_EXAMPLES[1]?.netlist || '',
  );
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
    <div className="grid h-full grid-cols-1 gap-4 p-4 lg:grid-cols-12">
      {/* Left: Netlist Editor */}
      <section className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-blue-500" />
            <h2 className="text-sm font-semibold">SPICE Netlist</h2>
          </div>

          <select
            aria-label="Load example circuit"
            defaultValue=""
            onChange={(e) => {
              const ex = SPICE_EXAMPLES.find((item) => item.id === e.target.value);
              if (ex) setNetlist(ex.netlist);
            }}
            className="rounded border border-slate-300 bg-transparent px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="" disabled>
              Load example...
            </option>
            {SPICE_EXAMPLES.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.name}
              </option>
            ))}
          </select>
        </div>

        <div className="min-h-[280px] flex-1">
          <SpiceEditor value={netlist} onChange={setNetlist} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <label className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300">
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
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-1.5 font-medium text-white hover:bg-blue-500 disabled:opacity-50"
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
      <section className="flex flex-col gap-4 lg:col-span-7">
        {result ? (
          <>
            <WaveformPlot result={result} />

            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
                <h3 className="font-semibold">Operating Point (.op) · {result.elapsedMs} ms</h3>
                {result.integratedNoiseVrms !== undefined && (
                  <div className="mt-1 font-mono text-amber-400">
                    Integrated Output Noise = {result.integratedNoiseVrms.toExponential(4)} Vrms
                  </div>
                )}
                <div className="mt-2 grid grid-cols-2 gap-1 font-mono text-[11px]">
                  {Object.entries(result.opVoltages).map(([node, v]) => (
                    <div
                      key={node}
                      className="flex justify-between rounded bg-slate-100 px-2 py-1 dark:bg-slate-800/60"
                    >
                      <span>V({node})</span>
                      <span>{v.toFixed(4)} V</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
                <h3 className="font-semibold">Measurements (.meas)</h3>
                {result.measurements.length === 0 ? (
                  <p className="mt-2 text-slate-500">No .meas statements in netlist.</p>
                ) : (
                  <ul className="mt-2 space-y-1 font-mono text-[11px]">
                    {result.measurements.map((m) => (
                      <li
                        key={m.name}
                        className="flex justify-between rounded bg-slate-100 px-2 py-1 dark:bg-slate-800/60"
                      >
                        <span>{m.name}</span>
                        <span>{m.value !== null ? m.value.toExponential(4) : m.detail}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="flex h-full min-h-[300px] items-center justify-center rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-slate-700">
            Select an example circuit or paste an extracted SPICE netlist, then click{' '}
            <strong className="mx-1">Run Simulation</strong>.
          </div>
        )}
      </section>
    </div>
  );
}
