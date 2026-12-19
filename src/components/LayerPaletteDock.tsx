import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, EyeOff, Lock, Unlock } from 'lucide-react';
import { getPdkById } from '../data/pdks';
import { useLayoutStore } from '../layout/layoutStore';
import { StdCellThumbnail } from '../layout/StdCellThumbnail';
import { useDesignStore } from '../store/designStore';

export function LayerPaletteDock() {
  const pdkId = useDesignStore((s) => s.pdkId);
  const tech = useDesignStore((s) => s.tech);
  const library = useDesignStore((s) => s.library);
  const toggleLayerVisible = useDesignStore((s) => s.toggleLayerVisible);
  const toggleLayerSelectable = useDesignStore((s) => s.toggleLayerSelectable);

  const activeLayer = useLayoutStore((s) => s.activeLayer);
  const setActiveLayer = useLayoutStore((s) => s.setActiveLayer);
  const setPathWidthDbu = useLayoutStore((s) => s.setPathWidthDbu);
  const setPlacingCellName = useLayoutStore((s) => s.setPlacingCellName);
  const leftDockOpen = useLayoutStore((s) => s.leftDockOpen);
  const leftDockWidth = useLayoutStore((s) => s.leftDockWidth);
  const setDockOpen = useLayoutStore((s) => s.setDockOpen);
  const setDockWidth = useLayoutStore((s) => s.setDockWidth);

  const [subTab, setSubTab] = useState<'layers' | 'cells'>('layers');
  const draggingRef = useRef(false);

  const pdk = getPdkById(pdkId);
  const activeSpec = pdk.layers.find((l) => l.id === activeLayer) ?? pdk.layers[0];
  const minWidthNm = (activeSpec?.minWidth ?? 2) * tech.lambdaNm;

  if (!leftDockOpen) {
    return (
      <div className="eda-surface flex w-7 shrink-0 flex-col items-center border-r py-2">
        <button
          type="button"
          onClick={() => {
            setDockOpen('left', true);
          }}
          title="Expand Layer Palette"
          aria-label="Expand Layer Palette"
          className="rounded p-1 hover:bg-slate-500/20"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <aside
      style={{ width: leftDockWidth }}
      className="eda-panel relative flex shrink-0 flex-col border-r text-xs select-none"
      aria-label="Layer Palette Dock"
    >
      <div className="eda-surface flex h-8 items-center justify-between border-b px-2">
        <div className="flex h-full items-center gap-3">
          <button
            type="button"
            onClick={() => {
              setSubTab('layers');
            }}
            className={`flex h-full items-center border-b-2 px-0.5 text-[11px] font-medium transition ${
              subTab === 'layers'
                ? 'border-[var(--vlsi-accent)] text-[var(--vlsi-text)]'
                : 'border-transparent opacity-60 hover:opacity-100'
            }`}
          >
            Layers
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('cells');
            }}
            className={`flex h-full items-center border-b-2 px-0.5 text-[11px] font-medium transition ${
              subTab === 'cells'
                ? 'border-[var(--vlsi-accent)] text-[var(--vlsi-text)]'
                : 'border-transparent opacity-60 hover:opacity-100'
            }`}
          >
            Cells
          </button>
        </div>
        <button
          type="button"
          onClick={() => {
            setDockOpen('left', false);
          }}
          title="Collapse Layer Palette"
          aria-label="Collapse Layer Palette"
          className="rounded p-1 opacity-60 hover:bg-white/[0.06] hover:opacity-100"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>
      </div>

      {subTab === 'layers' ? (
        <>
          <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-1.5">
            {pdk.layers.map((spec) => {
              const def = tech.layers[spec.id];
              const isSelected = activeLayer === spec.id;
              return (
                <div
                  key={spec.id}
                  className={`group flex h-[26px] items-center gap-1.5 rounded-[2px] border px-1.5 ${
                    isSelected ? 'eda-active-chip' : 'eda-hover border-transparent'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setActiveLayer(spec.id);
                      if (spec.minWidth > 0) setPathWidthDbu(spec.minWidth * tech.lambdaNm);
                    }}
                    className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                  >
                    <span
                      className="h-3 w-3 shrink-0 rounded-[3px] border border-white/25"
                      style={{
                        backgroundColor: def.color,
                        opacity: Math.min(1, spec.alpha + 0.3),
                        backgroundImage:
                          spec.stipple !== 'solid'
                            ? 'repeating-linear-gradient(45deg, transparent, transparent 2px, rgba(255,255,255,0.28) 2px, rgba(255,255,255,0.28) 3px)'
                            : undefined,
                      }}
                    />
                    <span className="truncate text-[11.5px] font-medium">{spec.name}</span>
                  </button>
                  <span className="eda-kbd shrink-0">{spec.hotkey}</span>
                  <button
                    type="button"
                    aria-label={`Toggle ${spec.name} visibility`}
                    onClick={() => {
                      toggleLayerVisible(spec.id);
                    }}
                    className={`rounded p-0.5 transition ${
                      !def.visible
                        ? 'text-rose-400 opacity-100'
                        : 'opacity-0 group-hover:opacity-75 hover:!opacity-100 focus-visible:opacity-100'
                    }`}
                  >
                    {def.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                  </button>
                  <button
                    type="button"
                    aria-label={`Toggle ${spec.name} lock`}
                    onClick={() => {
                      toggleLayerSelectable(spec.id);
                    }}
                    className={`rounded p-0.5 transition ${
                      !def.selectable
                        ? 'text-amber-400 opacity-100'
                        : 'opacity-0 group-hover:opacity-75 hover:!opacity-100 focus-visible:opacity-100'
                    }`}
                  >
                    {def.selectable ? <Unlock className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                  </button>
                </div>
              );
            })}
          </div>

          <div className="eda-surface flex items-center justify-between border-t px-2.5 py-2 font-mono text-[10px]">
            <span className="truncate font-semibold">{activeSpec?.name ?? activeLayer}</span>
            <span className="eda-muted shrink-0">
              min {activeSpec?.minWidth ?? 2}λ ({(minWidthNm / 1000).toFixed(2)}µm)
            </span>
          </div>
        </>
      ) : (
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2">
          <div className="eda-muted text-[10px] font-medium uppercase tracking-wider">
            Place Subcell Instance
          </div>
          {Object.keys(library.cells).map((cname) => {
            const c = library.cells[cname];
            if (!c) return null;
            return (
              <div key={cname} className="eda-card p-2">
                <div className="mb-1.5 flex items-center justify-between font-mono text-[11px]">
                  <span className="truncate font-semibold">{cname}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setPlacingCellName(cname);
                    }}
                    className="eda-active-chip rounded-md border px-2 py-0.5 text-[10px] font-semibold transition hover:brightness-110"
                  >
                    Place
                  </button>
                </div>
                <StdCellThumbnail cell={c} tech={tech} />
              </div>
            );
          })}
        </div>
      )}

      {/* Resize Drag Handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        onPointerDown={(e) => {
          draggingRef.current = true;
          const startX = e.clientX;
          const startW = leftDockWidth;
          const onMove = (ev: PointerEvent) => {
            if (draggingRef.current) setDockWidth('left', startW + (ev.clientX - startX));
          };
          const onUp = () => {
            draggingRef.current = false;
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
          };
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        }}
        className="absolute top-0 right-0 h-full w-1 cursor-col-resize hover:bg-blue-500/60"
      />
    </aside>
  );
}
