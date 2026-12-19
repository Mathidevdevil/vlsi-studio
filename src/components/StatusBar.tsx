import { ChevronDown, ChevronUp } from 'lucide-react';
import { getPdkById } from '../data/pdks';
import { useLayoutStore } from '../layout/layoutStore';
import { useDesignStore } from '../store/designStore';

interface StatusBarProps {
  readonly mosCount: number;
  readonly netCount: number;
  readonly drcCount: number;
  readonly lvsStatus: 'clean' | 'mismatch' | 'empty';
}

export function StatusBar({ mosCount, netCount, drcCount, lvsStatus }: StatusBarProps) {
  const activeTab = useDesignStore((s) => s.activeTab);
  const pdkId = useDesignStore((s) => s.pdkId);
  const tech = useDesignStore((s) => s.tech);
  const coordUnit = useDesignStore((s) => s.coordUnit);
  const setCoordUnit = useDesignStore((s) => s.setCoordUnit);
  const zenMode = useDesignStore((s) => s.zenMode);
  const setZenMode = useDesignStore((s) => s.setZenMode);

  const cursorWorld = useLayoutStore((s) => s.cursorWorld);
  const dragDelta = useLayoutStore((s) => s.dragDelta);
  const viewport = useLayoutStore((s) => s.viewport);
  const snapStepLambda = useLayoutStore((s) => s.snapStepLambda);
  const activeLayer = useLayoutStore((s) => s.activeLayer);
  const schematicReadout = useLayoutStore((s) => s.schematicReadout);
  const bottomDrawerOpen = useLayoutStore((s) => s.bottomDrawerOpen);
  const toggleBottomDrawer = useLayoutStore((s) => s.toggleBottomDrawer);
  const setBottomDrawerTab = useLayoutStore((s) => s.setBottomDrawerTab);
  const setShowLvsModal = useLayoutStore((s) => s.setShowLvsModal);
  const setRightInspectorTab = useLayoutStore((s) => s.setRightInspectorTab);

  const pdk = getPdkById(pdkId);
  const activeLayerDef = tech.layers[activeLayer];
  const lamX = (cursorWorld.x / tech.lambdaNm).toFixed(1);
  const lamY = (cursorWorld.y / tech.lambdaNm).toFixed(1);
  const umX = (cursorWorld.x / 1000).toFixed(3);
  const umY = (cursorWorld.y / 1000).toFixed(3);
  const fmtSigned = (n: number, dec: number) => `${n >= 0 ? '+' : ''}${n.toFixed(dec)}`;
  const dLamX = dragDelta ? fmtSigned(dragDelta.x / tech.lambdaNm, 1) : '';
  const dLamY = dragDelta ? fmtSigned(dragDelta.y / tech.lambdaNm, 1) : '';

  const schReadout = activeTab === 'schematic' ? schematicReadout : null;

  return (
    <footer className="eda-surface flex h-[24px] shrink-0 items-center justify-between border-t px-2 font-mono text-[10.5px] tabular-nums">
      <div className="flex min-w-0 items-center gap-2">
        {schReadout ? (
          <>
            <span className="truncate font-medium">
              X {schReadout.x}, Y {schReadout.y}
            </span>
            {schReadout.delta && (
              <span className="text-sky-400">
                dX {schReadout.delta.x >= 0 ? '+' : ''}
                {schReadout.delta.x} dY {schReadout.delta.y >= 0 ? '+' : ''}
                {schReadout.delta.y}
              </span>
            )}
            {schReadout.snappedPin && (
              <span className="rounded-[2px] border border-emerald-500/40 bg-emerald-500/15 px-1 text-[10px] text-emerald-400">
                PIN {schReadout.snappedPin}
              </span>
            )}
            <span className="eda-muted hidden sm:inline">Grid {schReadout.grid}</span>
            <span className="eda-muted hidden md:inline">{Math.round(schReadout.zoom * 100)}%</span>
          </>
        ) : (
          <>
            <span className="truncate font-medium">
              {lamX}λ, {lamY}λ{' '}
              <span className="eda-muted">
                ({umX}, {umY} µm)
              </span>
            </span>
            {dragDelta && (
              <span className="text-sky-400">
                dX {dLamX}λ dY {dLamY}λ
              </span>
            )}
            <span className="hidden h-3 w-px bg-[var(--vlsi-border)] sm:inline-block" />
            <span className="eda-muted hidden sm:inline">Grid {snapStepLambda}λ</span>
            <span className="eda-muted hidden md:inline">{Math.round(viewport.scale * 1000)}%</span>
            <span className="hidden h-3 w-px bg-[var(--vlsi-border)] sm:inline-block" />
            <span className="hidden items-center gap-1.5 truncate text-[10px] sm:inline-flex">
              <i
                className="inline-block h-2 w-2 rounded-[2px] border border-white/20"
                style={{ backgroundColor: activeLayerDef.color }}
              />
              <span className="eda-muted">{activeLayerDef.name}</span>
            </span>
          </>
        )}
        {zenMode && (
          <button
            type="button"
            onClick={() => {
              setZenMode(false);
            }}
            className="eda-active-chip rounded-[2px] border px-1.5 py-0 text-[10px]"
          >
            Zen (Esc)
          </button>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1 text-[10px]">
        <button
          type="button"
          onClick={toggleBottomDrawer}
          title="Toggle Console / DRC / Log drawer"
          className={`eda-input eda-hover inline-flex items-center gap-1 rounded-[2px] border px-1.5 py-0 ${
            bottomDrawerOpen ? 'eda-active-chip' : ''
          }`}
        >
          {bottomDrawerOpen ? (
            <ChevronDown className="h-3 w-3" />
          ) : (
            <ChevronUp className="h-3 w-3" />
          )}
          Console
        </button>
        <span className="eda-input rounded-[2px] border px-1.5 py-0">MOS {mosCount}</span>
        <span className="eda-input rounded-[2px] border px-1.5 py-0">Nets {netCount}</span>
        <button
          type="button"
          onClick={() => {
            setRightInspectorTab('drc');
            setBottomDrawerTab('drc');
          }}
          className={`rounded-[2px] border px-1.5 py-0 font-medium ${
            drcCount === 0
              ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-400'
              : 'border-rose-500/40 bg-rose-500/15 text-rose-400'
          }`}
        >
          DRC: {drcCount}
        </button>
        <button
          type="button"
          onClick={() => {
            setShowLvsModal(true);
          }}
          className={`rounded-[2px] border px-1.5 py-0 font-medium ${
            lvsStatus === 'clean'
              ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-400'
              : lvsStatus === 'mismatch'
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-400'
                : 'eda-input opacity-75'
          }`}
          title="Open Layout-vs-Schematic report"
        >
          LVS: {lvsStatus === 'clean' ? 'Clean' : lvsStatus === 'mismatch' ? 'Mismatch' : '—'}
        </button>
        <button
          type="button"
          onClick={() => {
            setCoordUnit(coordUnit === 'lambda' ? 'um' : 'lambda');
          }}
          className="eda-input eda-hover rounded-[2px] border px-1.5 py-0 font-semibold"
          title="Toggle λ / µm display units"
        >
          {coordUnit === 'lambda' ? 'λ' : 'µm'}
        </button>
        <span className="eda-muted hidden pl-1 lg:inline" title={pdk.disclaimer}>
          {pdk.id} · 1λ={pdk.lambdaNm}nm · {pdk.vdd}V · {pdk.metalCount}M
        </span>
      </div>
    </footer>
  );
}
