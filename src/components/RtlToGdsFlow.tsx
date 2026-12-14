import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Cpu, Download, Layers, Play } from 'lucide-react';
import { getCellBoundingBox } from '../core/flatten';
import { useLayoutStore } from '../layout/layoutStore';
import { fitToBBox } from '../layout/viewport';
import { downloadLibraryGds, executeRtlToGdsFlow } from '../rtl2gds/flowRunner';
import { VERILOG_EXAMPLES } from '../rtl2gds/examples';
import { useRtl2GdsStore } from '../rtl2gds/rtl2gdsStore';
import { extractVerilogModuleNames } from '../rtl2gds/tsSynth';
import { SyncedViewsCard } from '../rtl2gds/SyncedViewsCard';
import { VerilogEditor } from '../rtl2gds/VerilogEditor';
import { sharedFlattenCache, useDesignStore } from '../store/designStore';
import { useToastStore } from '../ui/toastStore';
import { RtlFloorplanParams } from './RtlFloorplanParams';

const STEPS = [
  { id: 1, title: '1. Verilog RTL' },
  { id: 2, title: '2. Synthesis' },
  { id: 3, title: '3. Floorplan & Place' },
  { id: 4, title: '4. CTS & Routing' },
  { id: 5, title: '5. Sign-Off & GDSII' },
] as const;

export function RtlToGdsFlow() {
  const tech = useDesignStore((s) => s.tech);
  const library = useDesignStore((s) => s.library);
  const setActiveCell = useDesignStore((s) => s.setActiveCell);
  const setActiveTab = useDesignStore((s) => s.setActiveTab);
  const setPhysicsSubTab = useDesignStore((s) => s.setPhysicsSubTab);
  const pushToast = useToastStore((s) => s.pushToast);

  const exampleId = useRtl2GdsStore((s) => s.exampleId);
  const verilog = useRtl2GdsStore((s) => s.verilog);
  const topModule = useRtl2GdsStore((s) => s.topModule);
  const backendUrl = useRtl2GdsStore((s) => s.backendUrl);
  const autoSyncViews = useRtl2GdsStore((s) => s.autoSyncViews);
  const liveAutoRun = useRtl2GdsStore((s) => s.liveAutoRun);
  const lastRunVerilog = useRtl2GdsStore((s) => s.lastRunVerilog);
  const stages = useRtl2GdsStore((s) => s.stages);
  const synthRes = useRtl2GdsStore((s) => s.synthRes);
  const pnrRes = useRtl2GdsStore((s) => s.pnrRes);
  const syncSummary = useRtl2GdsStore((s) => s.syncSummary);
  const logs = useRtl2GdsStore((s) => s.logs);
  const errorMsg = useRtl2GdsStore((s) => s.errorMsg);

  const setExampleId = useRtl2GdsStore((s) => s.setExampleId);
  const setVerilog = useRtl2GdsStore((s) => s.setVerilog);
  const setTopModule = useRtl2GdsStore((s) => s.setTopModule);
  const setBackendUrl = useRtl2GdsStore((s) => s.setBackendUrl);
  const setAutoSyncViews = useRtl2GdsStore((s) => s.setAutoSyncViews);
  const setLiveAutoRun = useRtl2GdsStore((s) => s.setLiveAutoRun);
  const setErrorMsg = useRtl2GdsStore((s) => s.setErrorMsg);

  const [utilization, setUtilization] = useState(55);
  const [aspectRatio, setAspectRatio] = useState(1.0);
  const [clockPeriodNs, setClockPeriodNs] = useState(10);
  const [backendStatus, setBackendStatus] = useState<'idle' | 'online' | 'offline'>('idle');
  const [running, setRunning] = useState(false);
  const runningRef = useRef(false);

  const activeStep =
    stages.drc === 'done'
      ? 5
      : stages.pnr === 'done'
        ? 4
        : stages.pnr === 'running'
          ? 3
          : stages.synth === 'done'
            ? 2
            : 1;

  const checkBackendHealth = async () => {
    const base = backendUrl.trim().replace(/\/$/, '');
    if (!base) return;
    try {
      const r = await fetch(`${base}/health`);
      setBackendStatus(r.ok ? 'online' : 'offline');
      pushToast(r.ok ? 'OpenLane service reachable' : `OpenLane health HTTP ${r.status}`, 'info');
    } catch {
      setBackendStatus('offline');
      pushToast('OpenLane backend unreachable — Tier-1 browser flow active', 'info');
    }
  };

  const runFlow = useCallback(async () => {
    if (runningRef.current || !useRtl2GdsStore.getState().verilog.trim()) return;
    runningRef.current = true;
    setRunning(true);
    try {
      await executeRtlToGdsFlow({
        utilization,
        aspectRatio,
        clockPeriodNs,
        onBackendStatus: setBackendStatus,
      });
    } finally {
      runningRef.current = false;
      setRunning(false);
    }
  }, [aspectRatio, clockPeriodNs, utilization]);

  useEffect(() => {
    if (!liveAutoRun || !verilog.trim() || verilog === lastRunVerilog) return;
    const cleaned = verilog.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    const modCount = extractVerilogModuleNames(cleaned).length;
    const endCount = (cleaned.match(/\bendmodule\b/g) ?? []).length;
    if (modCount === 0 || modCount !== endCount) return;
    const timer = window.setTimeout(() => {
      void runFlow();
    }, 1100);
    return () => {
      window.clearTimeout(timer);
    };
  }, [lastRunVerilog, liveAutoRun, runFlow, verilog]);

  const openGeneratedInLayout = () => {
    if (!pnrRes) return;
    setActiveCell(pnrRes.cell.name);
    const bbox = getCellBoundingBox(library, pnrRes.cell.name, sharedFlattenCache);
    const ls = useLayoutStore.getState();
    ls.setViewport(fitToBBox(bbox, ls.canvasSize));
    setActiveTab('layout');
  };

  const exportGds = () => {
    if (pnrRes) downloadLibraryGds(library, tech, pnrRes.cell.name);
  };

  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 text-xs">
      {/* Guided Horizontal 5-Step Stepper */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {STEPS.map((step) => {
          const done = step.id <= activeStep && stages.drc === 'done';
          const current = step.id === activeStep;
          return (
            <div
              key={step.id}
              className={`eda-surface flex items-center justify-between rounded-lg border px-2.5 py-2 ${
                current ? 'border-blue-500 ring-1 ring-blue-500/40' : ''
              }`}
            >
              <span className="truncate font-medium">{step.title}</span>
              {done && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />}
            </div>
          );
        })}
      </div>

      <div className="grid gap-3 lg:grid-cols-12">
        {/* Left Column: RTL Input + Floorplan Controls + Backend URL */}
        <section className="eda-surface flex flex-col gap-3 rounded-xl border p-3 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">Step 1 · Verilog RTL</span>
            <select
              aria-label="Load Verilog example"
              value={exampleId}
              onChange={(e) => {
                const ex = VERILOG_EXAMPLES.find((x) => x.id === e.target.value);
                if (ex) {
                  setExampleId(ex.id);
                  setVerilog(ex.code);
                  setTopModule(ex.topModule);
                  setErrorMsg(null);
                }
              }}
              className="eda-panel rounded border px-2 py-1 text-[11px]"
            >
              <option value="">Load starter snippet...</option>
              {VERILOG_EXAMPLES.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name}
                </option>
              ))}
            </select>
          </div>

          <VerilogEditor
            value={verilog}
            onChange={(next) => {
              setErrorMsg(null);
              setVerilog(next);
              const mods = extractVerilogModuleNames(next);
              if (mods.length > 0 && !mods.includes(topModule)) {
                setTopModule(mods[mods.length - 1] ?? '');
              }
            }}
          />

          <RtlFloorplanParams
            utilization={utilization}
            aspectRatio={aspectRatio}
            clockPeriodNs={clockPeriodNs}
            topModule={topModule}
            backendUrl={backendUrl}
            backendStatus={backendStatus}
            onChangeUtil={setUtilization}
            onChangeAr={setAspectRatio}
            onChangeClk={setClockPeriodNs}
            onChangeTop={setTopModule}
            onChangeUrl={setBackendUrl}
            onPing={() => {
              void checkBackendHealth();
            }}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <label className="inline-flex cursor-pointer items-center gap-1.5 opacity-85">
              <input
                type="checkbox"
                checked={liveAutoRun}
                onChange={(e) => {
                  setLiveAutoRun(e.target.checked);
                }}
              />
              Auto-run when RTL changes
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 opacity-85">
              <input
                type="checkbox"
                checked={autoSyncViews}
                onChange={(e) => {
                  setAutoSyncViews(e.target.checked);
                }}
              />
              Auto-sync all views
            </label>
          </div>

          <button
            type="button"
            disabled={running || !verilog.trim()}
            onClick={() => {
              void runFlow();
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-500 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            {running ? 'Running RTL -> GDS...' : 'Run RTL to GDS Flow'}
          </button>

          {errorMsg && (
            <div className="rounded border border-red-500/40 bg-red-500/10 p-2 text-red-400">
              {errorMsg}
            </div>
          )}
        </section>

        {/* Right Column: Synced Outputs + Routing/DRC Metrics + Logs */}
        <section className="flex flex-col gap-3 lg:col-span-7">
          {synthRes && pnrRes && (
            <SyncedViewsCard
              synthRes={synthRes}
              pnrRes={pnrRes}
              syncSummary={syncSummary}
              onExportGds={exportGds}
              onOpenLayout={openGeneratedInLayout}
            />
          )}

          {pnrRes && (
            <div className="eda-surface flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3">
              <div className="font-mono text-[11px]">
                <strong>Sign-Off Summary:</strong> HPWL ≈ {pnrRes.totalHpwlDbu} nm ·{' '}
                {pnrRes.drc.checkedShapes} shapes · DRC {pnrRes.drc.violations.length} err · Target
                clk {clockPeriodNs} ns
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={openGeneratedInLayout}
                  className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white"
                >
                  <Layers className="h-3 w-3" /> Load Layout
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveCell(pnrRes.cell.name);
                    setPhysicsSubTab('stack');
                    setActiveTab('physics');
                  }}
                  className="inline-flex items-center gap-1 rounded bg-purple-600 px-2.5 py-1 text-[11px] font-medium text-white"
                >
                  <Cpu className="h-3 w-3" /> Load 3D View
                </button>
                <button
                  type="button"
                  onClick={exportGds}
                  className="eda-panel inline-flex items-center gap-1 rounded border px-2.5 py-1 text-[11px]"
                >
                  <Download className="h-3 w-3" /> .GDS
                </button>
              </div>
            </div>
          )}

          <div className="eda-surface flex-1 rounded-xl border p-3">
            <div className="font-semibold">OpenLane / Tier-1 Flow Stream</div>
            <pre className="mt-2 h-60 overflow-auto rounded bg-slate-950 p-3 font-mono text-[11px] text-slate-300">
              {logs.length > 0
                ? logs.join('\n')
                : 'Enter Verilog RTL or pick a snippet, set floorplan parameters, and run the 5-step RTL-to-GDS flow.'}
            </pre>
          </div>
        </section>
      </div>
    </div>
  );
}
