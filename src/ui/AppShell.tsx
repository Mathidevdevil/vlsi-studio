import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { BottomConsoleDrawer } from '../components/BottomConsoleDrawer';
import { LayoutWorkspace } from '../components/LayoutWorkspace';
import { LvsModal } from '../components/LvsModal';
import { PCellModal } from '../components/PCellModal';
import { RtlToGdsFlow } from '../components/RtlToGdsFlow';
import { SchematicEditor } from '../components/SchematicEditor';
import { Silicon3DView } from '../components/Silicon3DView';
import { SpicePanel } from '../components/SpicePanel';
import { StatusBar } from '../components/StatusBar';
import { TopHeaderBar } from '../components/TopHeaderBar';
import { getStudioTheme } from '../data/themes';
import { computeWorkspaceTelemetry, type WorkspaceTelemetry } from '../engine/extract';
import type { DrcViolation } from '../drc/types';
import { runDrcCheck } from '../engine/drc';
import { useSchematicStore } from '../schematic/schematicStore';
import { useDesignStore } from '../store/designStore';
import { decodeShareState } from '../utils/shareLink';
import { AboutView } from './AboutView';
import { CommandPalette } from './CommandPalette';
import { DocsView } from './DocsView';
import { GuidedTutorial } from './GuidedTutorial';
import { ToastContainer } from './ToastContainer';
import { useToastStore } from './toastStore';

export function AppShell() {
  const activeTab = useDesignStore((s) => s.activeTab);
  const library = useDesignStore((s) => s.library);
  const tech = useDesignStore((s) => s.tech);
  const activeCellName = useDesignStore((s) => s.activeCellName);
  const simulatorNetlist = useDesignStore((s) => s.simulatorNetlist);
  const studioTheme = useDesignStore((s) => s.studioTheme);
  const theme = useDesignStore((s) => s.theme);
  const zenMode = useDesignStore((s) => s.zenMode);
  const lastError = useDesignStore((s) => s.lastError);

  const undo = useDesignStore((s) => s.undo);
  const redo = useDesignStore((s) => s.redo);
  const clearError = useDesignStore((s) => s.clearError);
  const setPdk = useDesignStore((s) => s.setPdk);
  const loadLibrary = useDesignStore((s) => s.loadLibrary);
  const setSimulatorNetlist = useDesignStore((s) => s.setSimulatorNetlist);

  const schematicProject = useSchematicStore((s) => s.project);
  const loadSchematicProject = useSchematicStore((s) => s.loadProject);
  const schUndo = useSchematicStore((s) => s.undo);
  const schRedo = useSchematicStore((s) => s.redo);
  const pushToast = useToastStore((s) => s.pushToast);

  const effectiveUndo = activeTab === 'schematic' ? schUndo : undo;
  const effectiveRedo = activeTab === 'schematic' ? schRedo : redo;
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [drcViolations, setDrcViolations] = useState<readonly DrcViolation[]>([]);
  const [telemetry, setTelemetry] = useState<WorkspaceTelemetry>(() =>
    computeWorkspaceTelemetry(library, activeCellName, tech, schematicProject),
  );

  const themeSpec = getStudioTheme(studioTheme);

  // Sync Tailwind dark class + restore shareable compressed URL state once
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
  }, [theme]);

  useEffect(() => {
    if (!window.location.hash.startsWith('#vlsi=')) return;
    const shared = decodeShareState(window.location.hash);
    if (!shared) return;
    setPdk(shared.pdkId);
    loadLibrary(shared.library);
    loadSchematicProject(shared.schematic);
    setSimulatorNetlist(shared.simulatorNetlist);
    pushToast(`Restored shared workspace (${shared.library.topCellName})`, 'success');
  }, [loadLibrary, loadSchematicProject, pushToast, setPdk, setSimulatorNetlist]);

  // Global keyboard shortcuts (Ctrl+K, Ctrl+Z, Ctrl+Y / Ctrl+Shift+Z, Esc exits Zen Mode)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && useDesignStore.getState().zenMode) {
        useDesignStore.getState().setZenMode(false);
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const k = e.key.toLowerCase();
      if (k === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (k === 'z' && !e.shiftKey) {
        e.preventDefault();
        effectiveUndo();
      } else if ((k === 'z' && e.shiftKey) || k === 'y') {
        e.preventDefault();
        effectiveRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [effectiveRedo, effectiveUndo]);

  // Live debounced telemetry & DRC off synchronous render path (prevents freezes/OOM spikes)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        setTelemetry(computeWorkspaceTelemetry(library, activeCellName, tech, schematicProject));
      } catch {
        // Keep previous telemetry if transient state is incomplete
      }
    }, 350);
    return () => {
      window.clearTimeout(timer);
    };
  }, [activeCellName, library, schematicProject, tech]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const res = runDrcCheck(library, activeCellName, tech);
        setDrcViolations(res.violations);
      } catch {
        setDrcViolations([]);
      }
    }, 350);
    return () => {
      window.clearTimeout(timer);
    };
  }, [activeCellName, library, tech]);

  return (
    <div
      style={themeSpec.vars}
      data-has-sim={simulatorNetlist.length > 0}
      className="eda-bg flex h-screen w-screen flex-col overflow-hidden"
    >
      {!zenMode && <TopHeaderBar />}

      {lastError && (
        <div
          role="alert"
          className="flex shrink-0 items-center justify-between border-b border-red-500/30 bg-red-500/10 px-4 py-1.5 text-xs text-red-400"
        >
          <span>{lastError}</span>
          <button type="button" onClick={clearError} aria-label="Dismiss error">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {activeTab === 'layout' && <LayoutWorkspace />}
        {activeTab === 'schematic' && <SchematicEditor />}
        {activeTab === 'rtl2gds' && <RtlToGdsFlow />}
        {activeTab === 'simulate' && <SpicePanel />}
        {activeTab === 'physics' && <Silicon3DView />}
        {activeTab === 'docs' && (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <DocsView />
          </div>
        )}
        {activeTab === 'about' && (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <AboutView />
          </div>
        )}
      </main>

      {!zenMode && <BottomConsoleDrawer drcViolations={drcViolations} />}

      <StatusBar
        mosCount={telemetry.mosCount}
        netCount={telemetry.netCount}
        drcCount={drcViolations.length}
        lvsStatus={telemetry.lvsStatus}
      />

      <PCellModal />
      <LvsModal
        result={telemetry.lvsResult}
        mosCount={telemetry.mosCount}
        netCount={telemetry.netCount}
      />
      <CommandPalette
        open={paletteOpen}
        onClose={() => {
          setPaletteOpen(false);
        }}
      />
      <GuidedTutorial />
      <ToastContainer />
    </div>
  );
}
