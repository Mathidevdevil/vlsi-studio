import { useCallback, useEffect, useRef } from 'react';
import { produce } from 'immer';
import { Play, RefreshCw, Server } from 'lucide-react';
import { exportLibraryToGdsii } from '../io/gdsii';
import { useSchematicStore } from '../schematic/schematicStore';
import { useDesignStore } from '../store/designStore';
import { VERILOG_EXAMPLES } from './examples';
import { runPlaceAndRoute } from './pnr';
import { useRtl2GdsStore } from './rtl2gdsStore';
import { buildSchematicFromRtl } from './rtlToSchematic';
import { extractVerilogModuleNames, synthesizeVerilogWithYosys } from './synth';
import { SyncedViewsCard } from './SyncedViewsCard';
import { VerilogEditor } from './VerilogEditor';

export function Rtl2GdsView() {
  const tech = useDesignStore((s) => s.tech);
  const library = useDesignStore((s) => s.library);
  const loadLibrary = useDesignStore((s) => s.loadLibrary);
  const setActiveCell = useDesignStore((s) => s.setActiveCell);
  const setActiveTab = useDesignStore((s) => s.setActiveTab);
  const setSimulatorNetlist = useDesignStore((s) => s.setSimulatorNetlist);

  const loadSchematicProject = useSchematicStore((s) => s.loadProject);

  const exampleId = useRtl2GdsStore((s) => s.exampleId);
  const verilog = useRtl2GdsStore((s) => s.verilog);
  const topModule = useRtl2GdsStore((s) => s.topModule);
  const backendUrl = useRtl2GdsStore((s) => s.backendUrl);
  const autoSyncViews = useRtl2GdsStore((s) => s.autoSyncViews);
  const liveAutoRun = useRtl2GdsStore((s) => s.liveAutoRun);
  const stages = useRtl2GdsStore((s) => s.stages);
  const synthRes = useRtl2GdsStore((s) => s.synthRes);
  const pnrRes = useRtl2GdsStore((s) => s.pnrRes);
  const syncSummary = useRtl2GdsStore((s) => s.syncSummary);
  const lastRunVerilog = useRtl2GdsStore((s) => s.lastRunVerilog);
  const logs = useRtl2GdsStore((s) => s.logs);
  const errorMsg = useRtl2GdsStore((s) => s.errorMsg);

  const setExampleId = useRtl2GdsStore((s) => s.setExampleId);
  const setVerilog = useRtl2GdsStore((s) => s.setVerilog);
  const setTopModule = useRtl2GdsStore((s) => s.setTopModule);
  const setBackendUrl = useRtl2GdsStore((s) => s.setBackendUrl);
  const setAutoSyncViews = useRtl2GdsStore((s) => s.setAutoSyncViews);
  const setLiveAutoRun = useRtl2GdsStore((s) => s.setLiveAutoRun);
  const setStages = useRtl2GdsStore((s) => s.setStages);
  const setSynthRes = useRtl2GdsStore((s) => s.setSynthRes);
  const setPnrRes = useRtl2GdsStore((s) => s.setPnrRes);
  const setSyncSummary = useRtl2GdsStore((s) => s.setSyncSummary);
  const setLastRunVerilog = useRtl2GdsStore((s) => s.setLastRunVerilog);
  const setLogs = useRtl2GdsStore((s) => s.setLogs);
  const appendLogs = useRtl2GdsStore((s) => s.appendLogs);
  const setErrorMsg = useRtl2GdsStore((s) => s.setErrorMsg);

  const runningRef = useRef(false);

  const handleVerilogChange = (nextCode: string) => {
    setVerilog(nextCode);
    const mods = extractVerilogModuleNames(nextCode);
    if (mods.length > 0 && !mods.includes(useRtl2GdsStore.getState().topModule)) {
      const autoMod = mods[mods.length - 1];
      if (autoMod) setTopModule(autoMod);
    }
  };

  const runFlow = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    const st = useRtl2GdsStore.getState();
    setErrorMsg(null);
    setLogs([]);
    setStages({ synth: 'running', pnr: 'idle', drc: 'idle' });
    setLastRunVerilog(st.verilog);

    if (st.backendUrl.trim()) {
      try {
        appendLogs([`Submitting job to Tier-2 OpenLane backend: ${st.backendUrl}`]);
        const resp = await fetch(`${st.backendUrl.replace(/\/$/, '')}/jobs`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ verilog: st.verilog, topModule: st.topModule }),
        });
        if (!resp.ok) throw new Error(`Backend HTTP ${resp.status}`);
        const data = (await resp.json()) as { jobId: string; status: string };
        appendLogs([`Tier-2 Job ${data.jobId} queued (${data.status}).`]);
        setStages({ synth: 'done', pnr: 'done', drc: 'done' });
        runningRef.current = false;
        return;
      } catch (err) {
        appendLogs([
          `Tier-2 backend unreachable (${err instanceof Error ? err.message : String(err)}); falling back to Tier-1 browser flow.`,
        ]);
      }
    }

    try {
      appendLogs(['[1/3] Running @yowasp/yosys synthesis...']);
      const synth = await synthesizeVerilogWithYosys(st.verilog, st.topModule);
      setSynthRes(synth);
      setTopModule(synth.topModule);
      setStages({ synth: 'done', pnr: 'running', drc: 'idle' });
      appendLogs([
        `Synthesized "${synth.topModule}": ${synth.gates.length} cells (INV=${synth.cellCounts.INV}, NAND2=${synth.cellCounts.NAND2}, NOR2=${synth.cellCounts.NOR2}, DFF=${synth.cellCounts.DFF})`,
      ]);

      const pnr = runPlaceAndRoute(synth, tech);
      setPnrRes(pnr);
      setStages({ synth: 'done', pnr: 'done', drc: 'done' });
      appendLogs(pnr.log);

      if (useRtl2GdsStore.getState().autoSyncViews) {
        const curLib = useDesignStore.getState().library;
        const nextLib = produce(curLib, (draft) => {
          if (!draft.cells.DFF) {
            draft.cells.DFF = pnr.dffCell as (typeof draft.cells)[string];
          }
          draft.cells[pnr.cell.name] = pnr.cell as (typeof draft.cells)[string];
          draft.topCellName = pnr.cell.name;
        });
        loadLibrary(nextLib);
        setActiveCell(pnr.cell.name);

        const curSch = useSchematicStore.getState().project;
        const schSync = buildSchematicFromRtl(synth, curSch);
        loadSchematicProject(schSync.project);
        setSimulatorNetlist(schSync.compiled.fullSpiceSimText);

        setSyncSummary({
          cellName: pnr.cell.name,
          layoutShapes: pnr.drc.checkedShapes,
          schGates: synth.gates.length,
          schDevices: schSync.compiled.netlist.devices.length,
        });
        appendLogs([
          `Synced "${synth.topModule}" -> Layout (${pnr.drc.checkedShapes} shapes), Schematic (${synth.gates.length} gates), SPICE (${schSync.compiled.netlist.devices.length} FETs), and 3D Physics Stack.`,
        ]);
      }
    } catch (err) {
      setStages({ synth: 'error', pnr: 'idle', drc: 'idle' });
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      runningRef.current = false;
    }
  }, [
    appendLogs,
    loadLibrary,
    loadSchematicProject,
    setActiveCell,
    setErrorMsg,
    setLastRunVerilog,
    setLogs,
    setPnrRes,
    setSimulatorNetlist,
    setStages,
    setSyncSummary,
    setSynthRes,
    setTopModule,
    tech,
  ]);

  // Debounced live synthesis & cross-view sync when editing valid Verilog code
  useEffect(() => {
    if (!liveAutoRun || verilog === lastRunVerilog) return;
    const modCount = extractVerilogModuleNames(verilog).length;
    const endCount = (verilog.match(/\bendmodule\b/g) ?? []).length;
    if (modCount === 0 || modCount !== endCount) return;

    const timer = window.setTimeout(() => {
      void runFlow();
    }, 1400);
    return () => {
      window.clearTimeout(timer);
    };
  }, [lastRunVerilog, liveAutoRun, runFlow, verilog]);

  const buildMergedLibrary = () => {
    if (!pnrRes) return null;
    return produce(library, (draft) => {
      if (!draft.cells.DFF) {
        draft.cells.DFF = pnrRes.dffCell as (typeof draft.cells)[string];
      }
      draft.cells[pnrRes.cell.name] = pnrRes.cell as (typeof draft.cells)[string];
      draft.topCellName = pnrRes.cell.name;
    });
  };

  const openGeneratedInLayout = () => {
    const nextLib = buildMergedLibrary();
    if (!nextLib || !pnrRes) return;
    loadLibrary(nextLib);
    setActiveCell(pnrRes.cell.name);
    setActiveTab('layout');
  };

  const exportGeneratedGds = () => {
    const nextLib = buildMergedLibrary();
    if (!nextLib || !pnrRes) return;
    const bytes = exportLibraryToGdsii(nextLib, tech);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy.buffer], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${pnrRes.cell.name}.gds`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="grid h-full grid-cols-1 gap-4 p-4 lg:grid-cols-12">
      {/* Left: Verilog Editor */}
      <section className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Verilog RTL Input</h2>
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
            className="rounded border border-slate-300 bg-transparent px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="">Load example (optional)...</option>
            {VERILOG_EXAMPLES.map((ex) => (
              <option key={ex.id} value={ex.id}>
                {ex.name}
              </option>
            ))}
          </select>
        </div>

        <VerilogEditor value={verilog} onChange={handleVerilogChange} />

        <div className="grid gap-2 text-xs sm:grid-cols-2">
          <label className="block">
            Top Module
            <input
              type="text"
              value={topModule}
              onChange={(e) => {
                setTopModule(e.target.value);
              }}
              className="mt-1 w-full rounded border border-slate-300 bg-transparent px-2 py-1 font-mono dark:border-slate-700"
            />
          </label>
          <label className="block">
            <span className="inline-flex items-center gap-1">
              <Server className="h-3 w-3" /> Tier-2 Backend URL (opt.)
            </span>
            <input
              type="url"
              value={backendUrl}
              onChange={(e) => {
                setBackendUrl(e.target.value);
              }}
              placeholder="http://localhost:8080"
              className="mt-1 w-full rounded border border-slate-300 bg-transparent px-2 py-1 font-mono dark:border-slate-700"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <label className="inline-flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={autoSyncViews}
              onChange={(e) => {
                setAutoSyncViews(e.target.checked);
              }}
            />
            Auto-sync Layout, Schematic, SPICE &amp; 3D Physics
          </label>
          <label className="inline-flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={liveAutoRun}
              onChange={(e) => {
                setLiveAutoRun(e.target.checked);
              }}
            />
            <RefreshCw className="h-3 w-3" />
            Live auto-run on RTL edit
          </label>
        </div>

        <button
          type="button"
          disabled={!verilog.trim()}
          onClick={() => {
            void runFlow();
          }}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" />
          Run RTL to GDS Flow
        </button>

        {errorMsg && (
          <div className="rounded border border-red-500/40 bg-red-500/10 p-2 text-xs text-red-400">
            {errorMsg}
          </div>
        )}
      </section>

      {/* Right: Pipeline Status, Synced Views, Logs */}
      <section className="flex flex-col gap-4 lg:col-span-7">
        <div className="grid grid-cols-3 gap-3 text-xs">
          {(
            [
              ['synth', '1. Yosys Synthesis'],
              ['pnr', '2. Place & Route'],
              ['drc', '3. Layout & DRC'],
            ] as const
          ).map(([key, label]) => (
            <div
              key={key}
              className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900"
            >
              <span className="font-medium">{label}</span>
              <span
                className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                  stages[key] === 'done'
                    ? 'bg-emerald-500/20 text-emerald-400'
                    : stages[key] === 'running'
                      ? 'bg-blue-500/20 text-blue-400'
                      : stages[key] === 'error'
                        ? 'bg-red-500/20 text-red-400'
                        : 'bg-slate-700/40 text-slate-400'
                }`}
              >
                {stages[key]}
              </span>
            </div>
          ))}
        </div>

        {synthRes && pnrRes && (
          <SyncedViewsCard
            synthRes={synthRes}
            pnrRes={pnrRes}
            syncSummary={syncSummary}
            onExportGds={exportGeneratedGds}
            onOpenLayout={openGeneratedInLayout}
          />
        )}

        <div className="flex-1 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Pipeline Log</h3>
            <span className="text-[11px] text-slate-400">
              RTL → Yosys Gates → Physical Layout (DRC) + Schematic (MOSFETs) + SPICE + 3D Stack
            </span>
          </div>
          <pre className="mt-2 h-56 overflow-auto rounded bg-slate-950 p-3 font-mono text-[11px] text-slate-300">
            {logs.length > 0
              ? logs.join('\n')
              : 'Enter any Verilog/SystemVerilog module — edits auto-run when valid (or click "Run RTL to GDS Flow") and sync Layout, Schematic, SPICE, and 3D Physics.'}
          </pre>
        </div>
      </section>
    </div>
  );
}
