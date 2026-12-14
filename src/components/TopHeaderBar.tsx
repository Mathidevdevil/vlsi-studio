import {
  Activity,
  BookOpen,
  Cpu,
  Info,
  Layers,
  Maximize2,
  Palette,
  Share2,
  Wand2,
  Workflow,
} from 'lucide-react';
import { getCellBoundingBox } from '../core/flatten';
import { PDK_CATALOG, getPdkById } from '../data/pdks';
import { TEMPLATE_CATALOG, buildTemplateWorkspace } from '../data/templates';
import { STUDIO_THEMES, type StudioThemeId } from '../data/themes';
import { useLayoutStore } from '../layout/layoutStore';
import { fitToBBox } from '../layout/viewport';
import { useSchematicStore } from '../schematic/schematicStore';
import { sharedFlattenCache, useDesignStore, type StudioTab } from '../store/designStore';
import { useToastStore } from '../ui/toastStore';
import { encodeShareState } from '../utils/shareLink';
import { TopHeaderFileMenu } from './TopHeaderFileMenu';

const PRIMARY_TABS: ReadonlyArray<{ id: StudioTab; label: string; icon: typeof Layers }> = [
  { id: 'layout', label: 'Layout', icon: Layers },
  { id: 'schematic', label: 'Schematic', icon: Share2 },
  { id: 'rtl2gds', label: 'RTL -> GDS', icon: Workflow },
  { id: 'simulate', label: 'SPICE', icon: Activity },
  { id: 'physics', label: '3D View', icon: Cpu },
];

export function TopHeaderBar() {
  const activeTab = useDesignStore((s) => s.activeTab);
  const pdkId = useDesignStore((s) => s.pdkId);
  const library = useDesignStore((s) => s.library);
  const selectedTemplateId = useDesignStore((s) => s.selectedTemplateId);
  const studioTheme = useDesignStore((s) => s.studioTheme);
  const simulatorNetlist = useDesignStore((s) => s.simulatorNetlist);

  const setActiveTab = useDesignStore((s) => s.setActiveTab);
  const setPdk = useDesignStore((s) => s.setPdk);
  const setSelectedTemplateId = useDesignStore((s) => s.setSelectedTemplateId);
  const setStudioTheme = useDesignStore((s) => s.setStudioTheme);
  const toggleZenMode = useDesignStore((s) => s.toggleZenMode);
  const loadLibrary = useDesignStore((s) => s.loadLibrary);
  const setSimulatorNetlist = useDesignStore((s) => s.setSimulatorNetlist);

  const schematicProject = useSchematicStore((s) => s.project);
  const loadSchematicProject = useSchematicStore((s) => s.loadProject);
  const setShowPcellModal = useLayoutStore((s) => s.setShowPcellModal);
  const setViewport = useLayoutStore((s) => s.setViewport);
  const pushToast = useToastStore((s) => s.pushToast);

  const handleTemplateSelect = (templateId: string) => {
    const pdk = getPdkById(pdkId);
    const ws = buildTemplateWorkspace(templateId, pdk);
    loadLibrary(ws.library);
    loadSchematicProject(ws.schematic);
    setSimulatorNetlist(ws.simulatorNetlist);
    setSelectedTemplateId(templateId);
    const bbox = getCellBoundingBox(ws.library, ws.library.topCellName, sharedFlattenCache);
    setViewport(fitToBBox(bbox, useLayoutStore.getState().canvasSize));
    const entry = TEMPLATE_CATALOG.find((t) => t.id === templateId);
    pushToast(`Loaded template: ${entry?.name ?? templateId}`, 'info');
  };

  const handleShare = async () => {
    const hash = encodeShareState({
      v: 1,
      pdkId,
      library,
      schematic: schematicProject,
      simulatorNetlist,
    });
    window.history.replaceState(null, '', hash);
    try {
      await navigator.clipboard.writeText(window.location.href);
      pushToast('Shareable compressed URL copied to clipboard', 'success');
    } catch {
      pushToast('Share link written to URL hash', 'info');
    }
  };

  return (
    <header className="eda-surface relative z-30 flex h-[42px] shrink-0 flex-nowrap items-center justify-between gap-2 border-b px-3 text-[12px]">
      <div className="flex min-w-0 shrink-0 items-center gap-2">
        <div className="flex items-center gap-1.5 font-semibold tracking-tight">
          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-sky-500/20 font-mono text-[11px] font-bold text-sky-400 ring-1 ring-sky-400/40">
            VS
          </div>
          <span className="hidden whitespace-nowrap sm:inline">VLSI Studio</span>
        </div>

        <select
          aria-label="Template Cell selector"
          value={selectedTemplateId}
          onChange={(e) => {
            handleTemplateSelect(e.target.value);
          }}
          className="eda-input h-7 max-w-[168px] truncate rounded-md border px-2 text-[11px] focus:outline-none"
          title="Load built-in CMOS/Analog/Chip template"
        >
          {TEMPLATE_CATALOG.map((t) => (
            <option key={t.id} value={t.id}>
              {t.category}: {t.name}
            </option>
          ))}
        </select>
      </div>

      <nav
        className="eda-input flex shrink-0 items-center gap-0.5 rounded-lg border p-0.5"
        aria-label="Workspace mode tabs"
      >
        {PRIMARY_TABS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              data-tour={`nav-${id}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => {
                setActiveTab(id);
              }}
              className={`inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-md border border-transparent px-2.5 text-[11px] font-medium transition ${
                active ? 'eda-active-chip' : 'opacity-70 hover:bg-white/[0.04] hover:opacity-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span className="hidden md:inline">{label}</span>
            </button>
          );
        })}
      </nav>

      <div className="flex shrink-0 items-center gap-1">
        <select
          aria-label="PDK selector"
          value={pdkId}
          onChange={(e) => {
            setPdk(e.target.value);
            const next = getPdkById(e.target.value);
            pushToast(`Switched PDK to ${next.name} (educational)`, 'info');
          }}
          title="Active Educational PDK"
          className="eda-input h-7 max-w-[116px] truncate rounded-md border px-2 font-mono text-[11px] focus:outline-none"
        >
          {PDK_CATALOG.map((p) => (
            <option key={p.id} value={p.id}>
              PDK: {p.id}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => {
            setShowPcellModal(true);
            setActiveTab('layout');
          }}
          className="eda-active-chip inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-medium hover:brightness-110"
          title="Generate parameterized NMOS/PMOS PCell"
        >
          <Wand2 className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">Generate</span>
        </button>

        <TopHeaderFileMenu />

        <button
          type="button"
          onClick={() => {
            void handleShare();
          }}
          title="Copy shareable workspace link"
          aria-label="Share workspace"
          className="eda-input inline-flex h-7 w-7 items-center justify-center rounded-md border opacity-80 hover:opacity-100"
        >
          <Share2 className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={toggleZenMode}
          title="Zen Mode (Z)"
          aria-label="Toggle Zen Mode"
          className="eda-input inline-flex h-7 w-7 items-center justify-center rounded-md border opacity-80 hover:opacity-100"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>

        <label className="inline-flex items-center gap-1" title="Studio Theme">
          <Palette className="hidden h-3.5 w-3.5 opacity-60 sm:inline" />
          <select
            aria-label="Studio theme switcher"
            value={studioTheme}
            onChange={(e) => {
              setStudioTheme(e.target.value as StudioThemeId);
            }}
            className="eda-input h-7 max-w-[104px] rounded-md border px-1.5 text-[11px] focus:outline-none"
          >
            {STUDIO_THEMES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          onClick={() => {
            setActiveTab('docs');
          }}
          title="Documentation"
          aria-label="Open Docs"
          className={`inline-flex h-7 w-7 items-center justify-center rounded-md hover:bg-white/[0.05] ${
            activeTab === 'docs' ? 'text-sky-400' : 'opacity-65 hover:opacity-100'
          }`}
        >
          <BookOpen className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('about');
          }}
          title="About & Educational Scope"
          aria-label="About VLSI Studio"
          className={`inline-flex h-7 w-7 items-center justify-center rounded-md hover:bg-white/[0.05] ${
            activeTab === 'about' ? 'text-sky-400' : 'opacity-65 hover:opacity-100'
          }`}
        >
          <Info className="h-3.5 w-3.5" />
        </button>
      </div>
    </header>
  );
}
