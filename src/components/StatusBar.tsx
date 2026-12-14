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
  const pdkId = useDesignStore((s) => s.pdkId);
  const tech = useDesignStore((s) => s.tech);
  const coordUnit = useDesignStore((s) => s.coordUnit);
  const setCoordUnit = useDesignStore((s) => s.setCoordUnit);
  const zenMode = useDesignStore((s) => s.zenMode);
  const setZenMode = useDesignStore((s) => s.setZenMode);

  const cursorWorld = useLayoutStore((s) => s.cursorWorld);
  const activeLayer = useLayoutStore((s) => s.activeLayer);
  const setShowLvsModal = useLayoutStore((s) => s.setShowLvsModal);
  const setRightInspectorTab = useLayoutStore((s) => s.setRightInspectorTab);

  const pdk = getPdkById(pdkId);
  const lamX = (cursorWorld.x / tech.lambdaNm).toFixed(1);
  const lamY = (cursorWorld.y / tech.lambdaNm).toFixed(1);
  const umX = (cursorWorld.x / 1000).toFixed(3);
  const umY = (cursorWorld.y / 1000).toFixed(3);

  return (
    <footer className="eda-surface flex h-[24px] shrink-0 items-center justify-between border-t px-2.5 font-mono text-[11px]">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="truncate">
          {lamX}λ, {lamY}λ{' '}
          <span className="opacity-65">
            ({umX}, {umY} µm)
          </span>
        </span>
        <span className="hidden opacity-30 sm:inline">·</span>
        <span className="hidden truncate text-[10px] opacity-80 sm:inline">
          {tech.layers[activeLayer].name}
        </span>
        {zenMode && (
          <button
            type="button"
            onClick={() => {
              setZenMode(false);
            }}
            className="eda-active-chip rounded border px-1.5 py-0 text-[10px]"
          >
            Zen (Esc)
          </button>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1.5 text-[10px]">
        <span className="eda-input rounded border px-1.5 py-0">MOS {mosCount}</span>
        <span className="eda-input rounded border px-1.5 py-0">Nets {netCount}</span>
        <button
          type="button"
          onClick={() => {
            setRightInspectorTab('drc');
          }}
          className={`rounded px-1.5 py-0 ${
            drcCount === 0 ? 'bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/20 text-rose-400'
          }`}
        >
          DRC: {drcCount}
        </button>
        <button
          type="button"
          onClick={() => {
            setShowLvsModal(true);
          }}
          className={`rounded px-1.5 py-0 ${
            lvsStatus === 'clean'
              ? 'bg-emerald-500/15 text-emerald-400'
              : lvsStatus === 'mismatch'
                ? 'bg-amber-500/20 text-amber-400'
                : 'eda-input border opacity-75'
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
          className="eda-input rounded border px-1.5 py-0 opacity-85 hover:opacity-100"
          title="Toggle λ / µm ruler display units"
        >
          {coordUnit === 'lambda' ? 'λ' : 'µm'}
        </button>
        <span className="hidden opacity-65 md:inline" title={pdk.disclaimer}>
          {pdk.id} · 1λ={pdk.lambdaNm}nm · {pdk.vdd}V · {pdk.metalCount}M
        </span>
      </div>
    </footer>
  );
}
