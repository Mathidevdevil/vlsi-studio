import { Eye, EyeOff, Layers } from 'lucide-react';
import { getPdkById } from '../data/pdks';
import { PhysicsView } from '../physics/PhysicsView';
import { useDesignStore } from '../store/designStore';

export function Silicon3DView() {
  const pdkId = useDesignStore((s) => s.pdkId);
  const tech = useDesignStore((s) => s.tech);
  const toggleLayerVisible = useDesignStore((s) => s.toggleLayerVisible);
  const pdk = getPdkById(pdkId);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="eda-surface flex flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 text-xs">
        <div className="flex items-center gap-2">
          <Layers className="h-3.5 w-3.5 text-purple-400" />
          <span className="font-semibold">3D Silicon &amp; Device Physics</span>
          <span className="hidden font-mono text-[11px] opacity-70 md:inline">
            {pdk.name} Z-stack · 1x–10x Z scale · X/Y cross-section slice
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {pdk.layers
            .filter((l) => l.id !== 'labels')
            .slice(0, 10)
            .map((spec) => {
              const vis = tech.layers[spec.id].visible;
              return (
                <button
                  key={spec.id}
                  type="button"
                  onClick={() => {
                    toggleLayerVisible(spec.id);
                  }}
                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] ${
                    vis ? 'border-slate-500/40 bg-slate-500/10' : 'border-slate-500/20 opacity-45'
                  }`}
                  title={`Toggle ${spec.name} in 3D stack`}
                >
                  <i
                    className="inline-block h-2 w-2 rounded-xs"
                    style={{ backgroundColor: tech.layers[spec.id].color }}
                  />
                  {spec.shortName}
                  {vis ? <Eye className="h-2.5 w-2.5" /> : <EyeOff className="h-2.5 w-2.5" />}
                </button>
              );
            })}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        <PhysicsView />
      </div>
    </div>
  );
}
