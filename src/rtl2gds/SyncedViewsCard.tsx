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
    <div className="eda-card space-y-2.5 p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          Generated Cell: <span className="font-mono text-sky-400">{pnrRes.cell.name}</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={onExportGds}
            className="eda-input eda-hover inline-flex items-center gap-1.5 rounded-[2px] border px-2.5 py-1 font-medium"
          >
            <Download className="h-3.5 w-3.5" />
            Export .GDS
          </button>
          <button
            type="button"
            onClick={onOpenLayout}
            className="inline-flex items-center gap-1.5 rounded-[2px] border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1 font-semibold text-emerald-400 hover:bg-emerald-500/25"
          >
            <Layers className="h-3.5 w-3.5" />
            Open in Layout Editor
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px] sm:grid-cols-5">
        <div className="eda-input rounded-[2px] border px-2 py-1">
          INV: {synthRes.cellCounts.INV}
        </div>
        <div className="eda-input rounded-[2px] border px-2 py-1">
          NAND2: {synthRes.cellCounts.NAND2}
        </div>
        <div className="eda-input rounded-[2px] border px-2 py-1">
          NOR2: {synthRes.cellCounts.NOR2}
        </div>
        <div className="eda-input rounded-[2px] border px-2 py-1">
          DFF: {synthRes.cellCounts.DFF}
        </div>
        <div className="eda-input rounded-[2px] border px-2 py-1">
          DRC: {pnrRes.drc.violations.length} err
        </div>
      </div>

      {syncSummary && (
        <div className="rounded-[2px] border border-sky-500/30 bg-sky-500/10 p-2.5">
          <div className="mb-1.5 text-[11px] font-semibold text-sky-400">
            All Views Auto-Synced from &quot;{syncSummary.cellName}&quot;
          </div>
          <div className="flex flex-wrap gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={onOpenLayout}
              className="eda-input eda-hover inline-flex items-center gap-1.5 rounded-[2px] border px-2 py-1 font-medium"
            >
              <Layers className="h-3 w-3 text-emerald-400" />
              Layout ({syncSummary.layoutShapes} shapes)
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('schematic');
              }}
              className="eda-input eda-hover inline-flex items-center gap-1.5 rounded-[2px] border px-2 py-1 font-medium"
            >
              <Share2 className="h-3 w-3 text-sky-400" />
              Schematic ({syncSummary.schGates} gates)
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('simulate');
              }}
              className="eda-input eda-hover inline-flex items-center gap-1.5 rounded-[2px] border px-2 py-1 font-medium"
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
              className="eda-input eda-hover inline-flex items-center gap-1.5 rounded-[2px] border px-2 py-1 font-medium"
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
