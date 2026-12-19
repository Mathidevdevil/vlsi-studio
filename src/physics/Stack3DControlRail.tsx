import { Eye, EyeOff, Layers } from 'lucide-react';
import type { LayerId, TechFile } from '../core';
import type { MaterialVisualMode } from './techStack';

interface Stack3DControlRailProps {
  readonly tech: TechFile;
  readonly zScale: number;
  readonly explodePct: number;
  readonly clipXPct: number;
  readonly clipYPct: number;
  readonly materialMode: MaterialVisualMode;
  readonly showDielectric: boolean;
  readonly layerOpacities: Readonly<Partial<Record<LayerId, number>>>;
  readonly onChangeZScale: (v: number) => void;
  readonly onChangeExplode: (v: number) => void;
  readonly onChangeClipX: (v: number) => void;
  readonly onChangeClipY: (v: number) => void;
  readonly onChangeMaterialMode: (m: MaterialVisualMode) => void;
  readonly onToggleDielectric: () => void;
  readonly onToggleLayer: (id: LayerId) => void;
  readonly onChangeLayerOpacity: (id: LayerId, opacity: number) => void;
}

export function Stack3DControlRail(props: Stack3DControlRailProps) {
  const ordered = [...props.tech.layerOrder].filter((id) => id !== 'labels').reverse();

  return (
    <aside className="eda-panel flex w-60 shrink-0 flex-col border-l text-[11px] select-none">
      <div className="eda-surface flex h-7 items-center justify-between border-b px-2.5 font-semibold tracking-tight">
        <span>3D Stack Inspector</span>
        <Layers className="h-3.5 w-3.5 text-sky-400" />
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-2.5">
        <div className="space-y-2 border-b border-[var(--vlsi-border)] pb-2.5">
          <label className="block">
            <div className="flex justify-between font-mono text-[10.5px]">
              <span className="eda-muted">Z-Scale</span>
              <span className="tabular-nums">{props.zScale.toFixed(1)}x</span>
            </div>
            <input
              type="range"
              min={1}
              max={10}
              step={0.5}
              value={props.zScale}
              onChange={(e) => {
                props.onChangeZScale(Number(e.target.value));
              }}
              className="mt-1 w-full accent-sky-400"
            />
          </label>

          <label className="block">
            <div className="flex justify-between font-mono text-[10.5px]">
              <span className="eda-muted">Exploded View</span>
              <span className="tabular-nums">{props.explodePct}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={props.explodePct}
              onChange={(e) => {
                props.onChangeExplode(Number(e.target.value));
              }}
              className="mt-1 w-full accent-sky-400"
            />
          </label>

          <label className="block">
            <div className="flex justify-between font-mono text-[10.5px]">
              <span className="eda-muted">X Cross-Section</span>
              <span className="tabular-nums">{props.clipXPct}%</span>
            </div>
            <input
              type="range"
              min={5}
              max={100}
              value={props.clipXPct}
              onChange={(e) => {
                props.onChangeClipX(Number(e.target.value));
              }}
              className="mt-1 w-full accent-sky-400"
            />
          </label>

          <label className="block">
            <div className="flex justify-between font-mono text-[10.5px]">
              <span className="eda-muted">Y Cross-Section</span>
              <span className="tabular-nums">{props.clipYPct}%</span>
            </div>
            <input
              type="range"
              min={5}
              max={100}
              value={props.clipYPct}
              onChange={(e) => {
                props.onChangeClipY(Number(e.target.value));
              }}
              className="mt-1 w-full accent-sky-400"
            />
          </label>
        </div>

        <div className="space-y-1.5 border-b border-[var(--vlsi-border)] pb-2.5">
          <div className="eda-muted text-[10px] font-semibold uppercase tracking-wider">
            Rendering
          </div>
          <div className="eda-input grid grid-cols-2 gap-0.5 rounded-[2px] border p-0.5 text-[10.5px]">
            <button
              type="button"
              onClick={() => {
                props.onChangeMaterialMode('eda');
              }}
              className={`rounded-[2px] py-1 font-medium ${
                props.materialMode === 'eda' ? 'eda-active-chip' : 'eda-muted eda-hover'
              }`}
            >
              EDA Colors
            </button>
            <button
              type="button"
              onClick={() => {
                props.onChangeMaterialMode('silicon');
              }}
              className={`rounded-[2px] py-1 font-medium ${
                props.materialMode === 'silicon' ? 'eda-active-chip' : 'eda-muted eda-hover'
              }`}
            >
              Silicon PBR
            </button>
          </div>

          <label className="flex cursor-pointer items-center justify-between pt-0.5">
            <span className="eda-muted">ILD Oxide (SiO2)</span>
            <input
              type="checkbox"
              checked={props.showDielectric}
              onChange={props.onToggleDielectric}
            />
          </label>
        </div>

        <div className="space-y-1">
          <div className="eda-muted text-[10px] font-semibold uppercase tracking-wider">
            Process Stack Layers
          </div>
          {ordered.map((id) => {
            const def = props.tech.layers[id];
            const opPct = Math.round(
              (props.layerOpacities[id] ?? (id === 'nwell' || id === 'pwell' ? 0.28 : 0.98)) * 100,
            );
            return (
              <div
                key={id}
                className={`flex items-center gap-1.5 rounded-[2px] border border-transparent px-1 py-0.5 ${
                  def.visible ? 'eda-hover' : 'opacity-45'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    props.onToggleLayer(id);
                  }}
                  aria-label={`Toggle ${def.name} visibility`}
                  className="shrink-0 p-0.5"
                >
                  {def.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                </button>
                <i
                  className="h-2.5 w-2.5 shrink-0 rounded-[2px] border border-white/20"
                  style={{ backgroundColor: def.color }}
                />
                <span className="min-w-0 flex-1 truncate font-mono text-[10.5px]">
                  {def.shortName}
                </span>
                <input
                  type="range"
                  aria-label={`${def.name} opacity`}
                  min={15}
                  max={100}
                  step={5}
                  value={opPct}
                  onChange={(e) => {
                    props.onChangeLayerOpacity(id, Number(e.target.value) / 100);
                  }}
                  className="w-16 accent-sky-400"
                />
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
