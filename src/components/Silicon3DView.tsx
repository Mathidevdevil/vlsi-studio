import { Layers } from 'lucide-react';
import { getPdkById } from '../data/pdks';
import { PhysicsView } from '../physics/PhysicsView';
import { useDesignStore } from '../store/designStore';

export function Silicon3DView() {
  const pdkId = useDesignStore((s) => s.pdkId);
  const subTab = useDesignStore((s) => s.physicsSubTab);
  const setSubTab = useDesignStore((s) => s.setPhysicsSubTab);
  const pdk = getPdkById(pdkId);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="eda-surface flex flex-wrap items-center justify-between gap-2 border-b px-2.5 py-1 text-xs">
        <div className="flex items-center gap-2">
          <Layers className="h-3.5 w-3.5 text-sky-400" />
          <span className="font-semibold">3D Silicon &amp; Device Physics</span>
          <span className="eda-muted hidden font-mono text-[10.5px] md:inline">
            {pdk.name} Z-stack · Instanced PBR · X/Y cross-section
          </span>
        </div>

        <div className="eda-input flex gap-0.5 rounded-[2px] border p-0.5 text-[11px]">
          {(
            [
              ['stack', '3D Process Stack'],
              ['mosfet', 'MOSFET & IV'],
              ['bands', 'Bands & PN'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setSubTab(id);
              }}
              className={`rounded-[2px] border border-transparent px-2.5 py-0.5 font-medium ${
                subTab === id ? 'eda-active-chip font-semibold' : 'eda-muted eda-hover'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <PhysicsView />
      </div>
    </div>
  );
}
