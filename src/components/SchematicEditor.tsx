import { CheckCircle2, Play, ShieldAlert } from 'lucide-react';
import { computeWorkspaceTelemetry } from '../engine/extract';
import { useLayoutStore } from '../layout/layoutStore';
import { compileSchematicSheet } from '../schematic/netlister';
import { useSchematicStore } from '../schematic/schematicStore';
import { SchematicView } from '../schematic/SchematicView';
import { useDesignStore } from '../store/designStore';
import { useToastStore } from '../ui/toastStore';

export function SchematicEditor() {
  const library = useDesignStore((s) => s.library);
  const activeCellName = useDesignStore((s) => s.activeCellName);
  const tech = useDesignStore((s) => s.tech);
  const setSimulatorNetlist = useDesignStore((s) => s.setSimulatorNetlist);
  const setActiveTab = useDesignStore((s) => s.setActiveTab);

  const project = useSchematicStore((s) => s.project);
  const setShowLvsModal = useLayoutStore((s) => s.setShowLvsModal);
  const pushToast = useToastStore((s) => s.pushToast);

  const compiled = compileSchematicSheet(project);
  const ercCount = compiled.ercIssues.length;

  const handleSyncToSpice = () => {
    setSimulatorNetlist(compiled.fullSpiceSimText);
    setActiveTab('simulate');
    pushToast('Synced schematic netlist to SPICE simulator', 'success');
  };

  const handleRunLvs = () => {
    computeWorkspaceTelemetry(library, activeCellName, tech, project);
    setShowLvsModal(true);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="eda-surface flex flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-semibold">Schematic Composer</span>
          <span
            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] ${
              ercCount === 0
                ? 'bg-emerald-500/15 text-emerald-400'
                : 'bg-amber-500/20 text-amber-300'
            }`}
          >
            {ercCount === 0 ? (
              <CheckCircle2 className="h-3 w-3" />
            ) : (
              <ShieldAlert className="h-3 w-3" />
            )}
            ERC: {ercCount === 0 ? 'Clean' : `${ercCount} warning(s)`}
          </span>
          <span className="hidden opacity-70 sm:inline">Shortcut: R = Rotate selected</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleRunLvs}
            className="eda-panel rounded border px-2.5 py-1 text-[11px] hover:bg-slate-500/15"
          >
            Run LVS vs Layout
          </button>
          <button
            type="button"
            onClick={handleSyncToSpice}
            className="inline-flex items-center gap-1 rounded bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-blue-500"
          >
            <Play className="h-3 w-3" />
            Sync to SPICE
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <SchematicView />
      </div>
    </div>
  );
}
