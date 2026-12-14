import { produce } from 'immer';
import { getCellBoundingBox, type Library, type TechFile } from '../core';
import { exportLibraryToGdsii } from '../io/gdsii';
import { useLayoutStore } from '../layout/layoutStore';
import { fitToBBox } from '../layout/viewport';
import { useSchematicStore } from '../schematic/schematicStore';
import { sharedFlattenCache, useDesignStore } from '../store/designStore';
import { runYosysWorker } from '../workers/yosysClient';
import { submitAndPollOpenLaneJob } from './openlaneClient';
import { runPlaceAndRoute } from './pnr';
import { useRtl2GdsStore } from './rtl2gdsStore';
import { buildSchematicFromRtl } from './rtlToSchematic';
import { trySynthesizeFastVerilog } from './tsSynth';

export interface FlowParams {
  readonly utilization: number;
  readonly aspectRatio: number;
  readonly clockPeriodNs: number;
  readonly onBackendStatus: (status: 'idle' | 'online' | 'offline') => void;
}

export async function executeRtlToGdsFlow(params: FlowParams): Promise<void> {
  const rtl = useRtl2GdsStore.getState();
  const ds = useDesignStore.getState();
  if (!rtl.verilog.trim()) return;

  rtl.setErrorMsg(null);
  rtl.setLogs([]);
  rtl.setLastRunVerilog(rtl.verilog);
  rtl.setStages({ synth: 'running', pnr: 'idle', drc: 'idle' });

  const base = rtl.backendUrl.trim().replace(/\/$/, '');
  if (base) {
    try {
      rtl.appendLogs([
        `Submitting OpenLane job to ${base} (util=${params.utilization}%, AR=${params.aspectRatio}, clk=${params.clockPeriodNs}ns)...`,
      ]);
      params.onBackendStatus('online');
      rtl.setStages({ synth: 'done', pnr: 'running', drc: 'idle' });
      await submitAndPollOpenLaneJob(
        base,
        {
          verilog: rtl.verilog,
          topModule: rtl.topModule,
          utilization: params.utilization,
          aspectRatio: params.aspectRatio,
          clockPeriodNs: params.clockPeriodNs,
        },
        (nextLogs) => {
          rtl.setLogs(nextLogs);
        },
      );
    } catch (err) {
      params.onBackendStatus('offline');
      rtl.appendLogs([
        `OpenLane service unavailable (${err instanceof Error ? err.message : String(err)}); running Tier-1 browser Yosys + P&R.`,
      ]);
    }
  }

  try {
    const fastSynth = trySynthesizeFastVerilog(rtl.verilog, rtl.topModule);
    rtl.appendLogs([
      fastSynth
        ? '[Step 2/5] Running fast zero-WASM TypeScript RTL synthesizer...'
        : '[Step 2/5] Running @yowasp/yosys in isolated Web Worker...',
    ]);
    const synth = fastSynth ?? (await runYosysWorker(rtl.verilog, rtl.topModule));
    rtl.setSynthRes(synth);
    rtl.setTopModule(synth.topModule);
    rtl.setStages({ synth: 'done', pnr: 'running', drc: 'idle' });
    rtl.appendLogs([
      `Synthesis complete: ${synth.gates.length} stdcells (INV=${synth.cellCounts.INV}, NAND2=${synth.cellCounts.NAND2}, NOR2=${synth.cellCounts.NOR2}, DFF=${synth.cellCounts.DFF})`,
      `[Step 3-4/5] Floorplan (util=${params.utilization}%, AR=${params.aspectRatio}) + Placement + Routing (clk=${params.clockPeriodNs}ns)...`,
    ]);

    const curTech = useDesignStore.getState().tech;
    const pnr = runPlaceAndRoute(synth, curTech);
    rtl.setPnrRes(pnr);
    rtl.setStages({ synth: 'done', pnr: 'done', drc: 'done' });
    rtl.appendLogs(pnr.log);

    if (useRtl2GdsStore.getState().autoSyncViews) {
      const nextLib = produce(useDesignStore.getState().library, (draft) => {
        if (!draft.cells.DFF) draft.cells.DFF = pnr.dffCell as (typeof draft.cells)[string];
        draft.cells[pnr.cell.name] = pnr.cell as (typeof draft.cells)[string];
        draft.topCellName = pnr.cell.name;
      });
      ds.loadLibrary(nextLib);
      ds.setActiveCell(pnr.cell.name);
      const bbox = getCellBoundingBox(nextLib, pnr.cell.name, sharedFlattenCache);
      const ls = useLayoutStore.getState();
      ls.setViewport(fitToBBox(bbox, ls.canvasSize));

      const curSch = useSchematicStore.getState().project;
      const schSync = buildSchematicFromRtl(synth, curSch);
      useSchematicStore.getState().loadProject(schSync.project);
      ds.setSimulatorNetlist(schSync.compiled.fullSpiceSimText);
      ds.setPhysicsSubTab('stack');
      rtl.setSyncSummary({
        cellName: pnr.cell.name,
        layoutShapes: pnr.drc.checkedShapes,
        schGates: synth.gates.length,
        schDevices: schSync.compiled.netlist.devices.length,
      });
    }
  } catch (err) {
    rtl.setStages({ synth: 'error', pnr: 'idle', drc: 'idle' });
    rtl.setErrorMsg(err instanceof Error ? err.message : String(err));
  }
}

export function downloadLibraryGds(library: Library, tech: TechFile, cellName: string): void {
  const bytes = exportLibraryToGdsii(library, tech);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const url = URL.createObjectURL(new Blob([copy.buffer], { type: 'application/octet-stream' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${cellName}.gds`;
  a.click();
  URL.revokeObjectURL(url);
}
