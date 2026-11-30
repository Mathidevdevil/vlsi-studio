import { useEffect, useState } from 'react';
import {
  Activity,
  BookOpen,
  Command,
  Cpu,
  FolderDown,
  FolderUp,
  GraduationCap,
  Info,
  Layers,
  Moon,
  Redo2,
  Share2,
  Sun,
  Undo2,
  Workflow,
  X,
} from 'lucide-react';
import { deserializeUnifiedProject, serializeUnifiedProject } from '../io/project';
import { LayoutEditorView } from '../layout';
import { PhysicsView } from '../physics';
import { Rtl2GdsView } from '../rtl2gds';
import { SchematicView } from '../schematic';
import { useSchematicStore } from '../schematic/schematicStore';
import { SimulateView } from '../spice';
import { useDesignStore, type StudioTab } from '../store/designStore';
import { AboutView } from './AboutView';
import { CommandPalette } from './CommandPalette';
import { DocsView } from './DocsView';
import { GuidedTutorial } from './GuidedTutorial';
import { ToastContainer } from './ToastContainer';
import { useToastStore } from './toastStore';

const TABS: ReadonlyArray<{ id: StudioTab; label: string; icon: typeof Layers }> = [
  { id: 'layout', label: 'Layout', icon: Layers },
  { id: 'schematic', label: 'Schematic', icon: Share2 },
  { id: 'simulate', label: 'Simulate', icon: Activity },
  { id: 'physics', label: 'Physics', icon: Cpu },
  { id: 'rtl2gds', label: 'RTL to GDS', icon: Workflow },
  { id: 'docs', label: 'Docs', icon: BookOpen },
  { id: 'about', label: 'About', icon: Info },
];

export function AppShell() {
  const activeTab = useDesignStore((s) => s.activeTab);
  const library = useDesignStore((s) => s.library);
  const simulatorNetlist = useDesignStore((s) => s.simulatorNetlist);
  const theme = useDesignStore((s) => s.theme);
  const coordUnit = useDesignStore((s) => s.coordUnit);
  const canUndo = useDesignStore((s) => s.canUndo);
  const canRedo = useDesignStore((s) => s.canRedo);
  const undoLabel = useDesignStore((s) => s.undoLabel);
  const redoLabel = useDesignStore((s) => s.redoLabel);
  const lastError = useDesignStore((s) => s.lastError);

  const setActiveTab = useDesignStore((s) => s.setActiveTab);
  const toggleTheme = useDesignStore((s) => s.toggleTheme);
  const setCoordUnit = useDesignStore((s) => s.setCoordUnit);
  const undo = useDesignStore((s) => s.undo);
  const redo = useDesignStore((s) => s.redo);
  const clearError = useDesignStore((s) => s.clearError);
  const loadLibrary = useDesignStore((s) => s.loadLibrary);
  const setSimulatorNetlist = useDesignStore((s) => s.setSimulatorNetlist);

  const schematicProject = useSchematicStore((s) => s.project);
  const loadSchematicProject = useSchematicStore((s) => s.loadProject);
  const schCanUndo = useSchematicStore((s) => s.canUndo);
  const schCanRedo = useSchematicStore((s) => s.canRedo);
  const schUndo = useSchematicStore((s) => s.undo);
  const schRedo = useSchematicStore((s) => s.redo);

  const effectiveCanUndo = activeTab === 'schematic' ? schCanUndo : canUndo;
  const effectiveCanRedo = activeTab === 'schematic' ? schCanRedo : canRedo;
  const effectiveUndo = activeTab === 'schematic' ? schUndo : undo;
  const effectiveRedo = activeTab === 'schematic' ? schRedo : redo;
  const pushToast = useToastStore((s) => s.pushToast);
  const setTutorialOpen = useToastStore((s) => s.setTutorialOpen);

  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      if (e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      } else if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        effectiveUndo();
      } else if ((e.key.toLowerCase() === 'z' && e.shiftKey) || e.key.toLowerCase() === 'y') {
        e.preventDefault();
        effectiveRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [effectiveUndo, effectiveRedo]);

  const handleSaveUnifiedProject = () => {
    const json = serializeUnifiedProject({
      library,
      schematic: schematicProject,
      simulatorNetlist,
    });
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${library.name}.vlsiproj.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast(`Exported ${library.name}.vlsiproj.json`, 'success');
  };

  const handleOpenUnifiedProject = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const proj = deserializeUnifiedProject(text, schematicProject, simulatorNetlist);
      loadLibrary(proj.library);
      loadSchematicProject(proj.schematic);
      setSimulatorNetlist(proj.simulatorNetlist);
      pushToast(`Loaded unified project ${proj.library.name}`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900 sm:px-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-blue-600 text-xs font-bold text-white">
            VS
          </div>
          <span className="text-sm font-bold tracking-tight">VLSI Studio</span>
          <span className="hidden rounded-full border border-slate-300 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:border-slate-700 dark:text-slate-300 lg:inline-block">
            180nm Educational CMOS
          </span>
        </div>

        <nav className="flex items-center gap-1 overflow-x-auto" aria-label="Workspace tabs">
          {TABS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                data-tour={`nav-${id}`}
                onClick={() => {
                  setActiveTab(id);
                }}
                aria-current={active ? 'page' : undefined}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setPaletteOpen(true);
            }}
            title="Command Palette (Ctrl+K)"
            aria-label="Open command palette"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Command className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Ctrl+K</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTutorialOpen(true);
            }}
            title="Guided Tutorial"
            aria-label="Start guided tutorial"
            className="rounded-lg p-1.5 text-amber-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <GraduationCap className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={handleSaveUnifiedProject}
            title="Export Unified Project (.vlsiproj.json)"
            aria-label="Export unified project"
            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <FolderDown className="h-4 w-4" />
          </button>
          <label
            title="Open Unified Project (.vlsiproj.json)"
            className="cursor-pointer rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <FolderUp className="h-4 w-4" />
            <span className="sr-only">Open unified project</span>
            <input
              type="file"
              accept=".json,.vlsiproj.json"
              onChange={(e) => {
                void handleOpenUnifiedProject(e);
              }}
              className="hidden"
            />
          </label>

          <div className="mx-0.5 h-4 w-px bg-slate-200 dark:bg-slate-700" />

          <button
            type="button"
            disabled={!effectiveCanUndo}
            onClick={effectiveUndo}
            title={
              effectiveCanUndo
                ? `${activeTab === 'schematic' ? 'Undo schematic' : `Undo: ${undoLabel ?? ''}`} (Ctrl+Z)`
                : 'Nothing to undo'
            }
            aria-label="Undo"
            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={!effectiveCanRedo}
            onClick={effectiveRedo}
            title={
              effectiveCanRedo
                ? `${activeTab === 'schematic' ? 'Redo schematic' : `Redo: ${redoLabel ?? ''}`} (Ctrl+Shift+Z)`
                : 'Nothing to redo'
            }
            aria-label="Redo"
            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-35 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Redo2 className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              setCoordUnit(coordUnit === 'um' ? 'lambda' : 'um');
            }}
            className="rounded-lg border border-slate-300 px-2 py-1 font-mono text-xs hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            title="Toggle display units (microns / lambda)"
            aria-label="Toggle coordinate units"
          >
            {coordUnit === 'um' ? 'µm' : 'λ'}
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle color theme"
            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {lastError && (
        <div
          role="alert"
          className="flex items-center justify-between border-b border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-700 dark:text-red-300"
        >
          <span>{lastError}</span>
          <button type="button" onClick={clearError} aria-label="Dismiss error">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <main className="flex-1 overflow-auto">
        {activeTab === 'layout' && <LayoutEditorView />}
        {activeTab === 'schematic' && <SchematicView />}
        {activeTab === 'simulate' && <SimulateView />}
        {activeTab === 'physics' && <PhysicsView />}
        {activeTab === 'rtl2gds' && <Rtl2GdsView />}
        {activeTab === 'docs' && <DocsView />}
        {activeTab === 'about' && <AboutView />}
      </main>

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
