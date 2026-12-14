import { Activity, CheckCircle2, Cpu, Download, Layers, Share2 } from 'lucide-react';
import { useDesignStore } from '../store/designStore';
import { RtlOutputPreviews } from './RtlOutputPreviews';
import type { SyncSummary } from './rtl2gdsStore';
import type { PnrResult, SynthesizedNetlist } from './types';

interface SyncedViewsCardProps {
  readonly synthRes: SynthesizedNetlist;
  readonly pnrRes: PnrResult;
  readonly syncSummary: SyncSummary | null;
  readonly onExportGds: () => void;
  readonly onOpenLayout: () => void;
}

export function SyncedViewsCard({
  synthRes,
  pnrRes,
  syncSummary,
  onExportGds,
  onOpenLayout,
}: SyncedViewsCardProps) {
  const setActiveTab = useDesignStore((s) => s.setActiveTab);
  const setPhysicsSubTab = useDesignStore((s) => s.setPhysicsSubTab);

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          Generated Cell: <span className="font-mono">{pnrRes.cell.name}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onExportGds}
            className="inline-flex items-center gap-1.5 rounded border border-slate-300 px-3 py-1.5 font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            Export .GDS
          </button>
          <button
            type="button"
            onClick={onOpenLayout}
            className="inline-flex items-center gap-1.5 rounded bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-500"
          >
            <Layers className="h-3.5 w-3.5" />
            Open in Layout Editor
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 font-mono text-[11px] sm:grid-cols-5">
        <div className="rounded bg-slate-100 p-2 dark:bg-slate-800/60">
          INV: {synthRes.cellCounts.INV}
        </div>
        <div className="rounded bg-slate-100 p-2 dark:bg-slate-800/60">
          NAND2: {synthRes.cellCounts.NAND2}
        </div>
        <div className="rounded bg-slate-100 p-2 dark:bg-slate-800/60">
          NOR2: {synthRes.cellCounts.NOR2}
        </div>
        <div className="rounded bg-slate-100 p-2 dark:bg-slate-800/60">
          DFF: {synthRes.cellCounts.DFF}
        </div>
        <div className="rounded bg-slate-100 p-2 dark:bg-slate-800/60">
          DRC: {pnrRes.drc.violations.length} err
        </div>
      </div>

      {syncSummary && (
        <div className="rounded-lg border border-blue-500/30 bg-blue-500/10 p-2.5">
          <div className="mb-1.5 text-[11px] font-semibold text-blue-600 dark:text-blue-300">
            All Views Auto-Synced from &quot;{syncSummary.cellName}&quot;
          </div>
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={onOpenLayout}
              className="inline-flex items-center gap-1 rounded bg-slate-900/80 px-2.5 py-1 text-slate-200 hover:bg-slate-800"
            >
              <Layers className="h-3 w-3 text-emerald-400" />
              Layout ({syncSummary.layoutShapes} shapes)
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('schematic');
              }}
              className="inline-flex items-center gap-1 rounded bg-slate-900/80 px-2.5 py-1 text-slate-200 hover:bg-slate-800"
            >
              <Share2 className="h-3 w-3 text-sky-400" />
              Schematic ({syncSummary.schGates} gates)
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('simulate');
              }}
              className="inline-flex items-center gap-1 rounded bg-slate-900/80 px-2.5 py-1 text-slate-200 hover:bg-slate-800"
            >
              <Activity className="h-3 w-3 text-amber-400" />
              SPICE ({syncSummary.schDevices} FETs)
            </button>
            <button
              type="button"
              onClick={() => {
                setPhysicsSubTab('stack');
                setActiveTab('physics');
              }}
              className="inline-flex items-center gap-1 rounded bg-slate-900/80 px-2.5 py-1 text-slate-200 hover:bg-slate-800"
            >
              <Cpu className="h-3 w-3 text-purple-400" />
              3D Physics Stack
            </button>
          </div>
        </div>
      )}

      <RtlOutputPreviews
        cellName={pnrRes.cell.name}
        onOpenLayout={onOpenLayout}
        onOpenSchematic={() => {
          setActiveTab('schematic');
        }}
      />
    </div>
  );
}
