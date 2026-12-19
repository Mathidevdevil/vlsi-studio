import {
  Activity,
  BookOpen,
  Cpu,
  Info,
  Layers,
  Maximize2,
  Palette,
  Share2,
  Sparkles,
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
    <header className="eda-surface relative z-30 flex h-[40px] shrink-0 flex-nowrap items-center justify-between gap-2 border-b px-2.5 text-[11.5px]">
      <div className="flex min-w-0 shrink-0 items-center gap-2">
        <div className="flex items-center gap-1.5 font-semibold tracking-tight">
          <div className="eda-active-chip flex h-6 w-6 shrink-0 items-center justify-center rounded-[2px] border">
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" aria-hidden="true">
              <rect
                x="4"
                y="4"
                width="16"
                height="16"
                rx="1.5"
                stroke="currentColor"
                strokeWidth="1.8"
              />
              <rect
                x="8.5"
                y="8.5"
                width="7"
                height="7"
                rx="1"
                fill="currentColor"
                fillOpacity="0.28"
                stroke="currentColor"
                strokeWidth="1.4"
              />
              <path
                d="M9 2v2M15 2v2M9 20v2M15 20v2M2 9h2M2 15h2M20 9h2M20 15h2"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
          </div>
          <div className="hidden flex-col leading-none sm:flex">
            <span className="text-[12px] font-bold tracking-tight whitespace-nowrap">
              VLSI Studio
            </span>
            <span className="eda-muted mt-0.5 font-mono text-[8.5px] tracking-wider uppercase">
              IC CAD
            </span>
          </div>
        </div>

        <div className="hidden h-4 w-px bg-[var(--vlsi-border)] sm:block" />

        <select
          aria-label="Template Cell selector"
          value={selectedTemplateId}
          onChange={(e) => {
            handleTemplateSelect(e.target.value);
          }}
          className="eda-input h-[26px] max-w-[168px] truncate rounded-[2px] border px-1.5 text-[11px] font-medium focus:outline-none"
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
        className="eda-input flex shrink-0 items-center gap-0.5 rounded-[3px] border p-0.5"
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
              className={`inline-flex h-[22px] items-center gap-1.5 whitespace-nowrap rounded-[2px] border border-transparent px-2 text-[11px] font-medium ${
                active
                  ? 'eda-active-chip font-semibold'
                  : 'eda-muted eda-hover hover:text-[var(--vlsi-text)]'
              }`}
            >
              <Icon className="h-3 w-3" />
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
          className="eda-input h-[26px] max-w-[114px] truncate rounded-[2px] border px-1.5 font-mono text-[11px] focus:outline-none"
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
          className="eda-active-chip inline-flex h-[26px] items-center gap-1 rounded-[2px] border px-2 text-[11px] font-semibold hover:brightness-110"
          title="Generate parameterized NMOS/PMOS PCell"
        >
          <Sparkles className="h-3 w-3" />
          <span className="hidden lg:inline">Generate</span>
        </button>

        <TopHeaderFileMenu />

        <div className="hidden h-4 w-px bg-[var(--vlsi-border)] sm:block" />

        <div className="eda-input flex items-center gap-0.5 rounded-[2px] border p-0.5">
          <button
            type="button"
            onClick={() => {
              void handleShare();
            }}
            title="Copy shareable workspace link"
            aria-label="Share workspace"
            className="eda-hover inline-flex h-5 w-5 items-center justify-center rounded-[2px]"
          >
            <Share2 className="h-3 w-3" />
          </button>

          <button
            type="button"
            onClick={toggleZenMode}
            title="Zen Mode (Z)"
            aria-label="Toggle Zen Mode"
            className="eda-hover inline-flex h-5 w-5 items-center justify-center rounded-[2px]"
          >
            <Maximize2 className="h-3 w-3" />
          </button>
        </div>

        <label
          className="eda-input inline-flex h-[26px] items-center gap-1 rounded-[2px] border px-1.5"
          title="Studio Theme"
        >
          <Palette className="hidden h-3 w-3 opacity-65 sm:inline" />
          <select
            aria-label="Studio theme switcher"
            value={studioTheme}
            onChange={(e) => {
              setStudioTheme(e.target.value as StudioThemeId);
            }}
            className="max-w-[96px] bg-transparent text-[11px] font-medium focus:outline-none"
          >
            {STUDIO_THEMES.map((t) => (
              <option key={t.id} value={t.id} className="bg-[var(--vlsi-surface)]">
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
          className={`inline-flex h-[26px] w-[26px] items-center justify-center rounded-[2px] border ${
            activeTab === 'docs'
              ? 'eda-active-chip'
              : 'eda-hover border-transparent opacity-70 hover:opacity-100'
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
          className={`inline-flex h-[26px] w-[26px] items-center justify-center rounded-[2px] border ${
            activeTab === 'about'
              ? 'eda-active-chip'
              : 'eda-hover border-transparent opacity-70 hover:opacity-100'
          }`}
        >
          <Info className="h-3.5 w-3.5" />
        </button>
      </div>
    </header>
  );
}
