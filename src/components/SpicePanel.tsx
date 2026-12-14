import { Cpu, Download, Info, Layers, Share2 } from 'lucide-react';
import { useSchematicStore } from '../schematic/schematicStore';
import { SimulateView } from '../spice';
import { SPICE_EXAMPLES } from '../spice/examples';
import { useDesignStore } from '../store/designStore';
import { useToastStore } from '../ui/toastStore';
import { buildSpiceCirFromLayout, buildSpiceCirFromSchematic } from '../utils/spiceExport';

export function SpicePanel() {
  const library = useDesignStore((s) => s.library);
  const activeCellName = useDesignStore((s) => s.activeCellName);
  const tech = useDesignStore((s) => s.tech);
  const simulatorNetlist = useDesignStore((s) => s.simulatorNetlist);
  const setSimulatorNetlist = useDesignStore((s) => s.setSimulatorNetlist);
  const schematic = useSchematicStore((s) => s.project);
  const pushToast = useToastStore((s) => s.pushToast);

  const loadFromLayout = () => {
    const cir = buildSpiceCirFromLayout(library, activeCellName, tech);
    setSimulatorNetlist(cir);
    pushToast(`Loaded SPICE netlist from Layout "${activeCellName}"`, 'info');
  };

  const loadFromSchematic = () => {
    const cir = buildSpiceCirFromSchematic(schematic);
    setSimulatorNetlist(cir);
    pushToast(`Loaded SPICE netlist from Schematic "${schematic.activeSheetName}"`, 'info');
  };

  const applyPreset = (kind: 'tran' | 'dc' | 'ac' | 'noise') => {
    const idxMap = { tran: 1, dc: 1, ac: 2, noise: 4 };
    const ex = SPICE_EXAMPLES[idxMap[kind]] ?? SPICE_EXAMPLES[0];
    if (!ex) return;
    let next = ex.netlist;
    if (kind === 'dc') {
      next = next.replace(/\.tran .*$/m, '.dc Vin 0 1.8 0.05');
    }
    setSimulatorNetlist(next);
    pushToast(`Loaded .${kind.toUpperCase()} analysis preset`, 'info');
  };

  const handleDownloadCir = () => {
    const content = simulatorNetlist || buildSpiceCirFromLayout(library, activeCellName, tech);
    const url = URL.createObjectURL(new Blob([content], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeCellName}.cir`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="eda-surface flex flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={loadFromLayout}
            className="eda-panel inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] hover:bg-slate-500/15"
          >
            <Layers className="h-3 w-3 text-emerald-400" /> From Layout
          </button>
          <button
            type="button"
            onClick={loadFromSchematic}
            className="eda-panel inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] hover:bg-slate-500/15"
          >
            <Share2 className="h-3 w-3 text-sky-400" /> From Schematic
          </button>
          <div className="mx-1 h-4 w-px bg-slate-500/30" />
          {(['tran', 'dc', 'ac', 'noise'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => {
                applyPreset(mode);
              }}
              className="rounded border border-slate-500/30 px-2 py-0.5 font-mono text-[10px] hover:bg-blue-600/20"
            >
              .{mode.toUpperCase()}
            </button>
          ))}
          <button
            type="button"
            onClick={handleDownloadCir}
            className="inline-flex items-center gap-1 rounded border border-slate-500/30 px-2 py-0.5 text-[10px] hover:bg-slate-500/15"
          >
            <Download className="h-3 w-3" /> .CIR
          </button>
        </div>

        <div className="inline-flex items-center gap-1.5 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-300">
          <Info className="h-3 w-3 shrink-0" />
          <span>
            Preview analytical solver active — connect{' '}
            <code className="font-mono">ngspice.wasm</code> for full BSIM4.8 accuracy
          </span>
          <Cpu className="h-3 w-3 shrink-0 opacity-75" />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        <SimulateView />
      </div>
    </div>
  );
}
