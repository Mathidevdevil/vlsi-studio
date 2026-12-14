import { ChevronRight, Layers, Sliders } from 'lucide-react';
import { useState } from 'react';
import { LayoutCanvas } from '../layout/LayoutCanvas';
import { LayoutDialogs } from '../layout/LayoutDialogs';
import { useLayoutStore } from '../layout/layoutStore';
import { useDesignStore } from '../store/designStore';
import { InspectorDock } from './InspectorDock';
import { LayerPaletteDock } from './LayerPaletteDock';
import { LayoutToolStrip } from './LayoutToolStrip';

export function LayoutWorkspace() {
  const activeCellName = useDesignStore((s) => s.activeCellName);
  const zenMode = useDesignStore((s) => s.zenMode);
  const setZenMode = useDesignStore((s) => s.setZenMode);
  const setActiveCell = useDesignStore((s) => s.setActiveCell);
  const tech = useDesignStore((s) => s.tech);

  const hierarchyStack = useLayoutStore((s) => s.hierarchyStack);
  const activeLayer = useLayoutStore((s) => s.activeLayer);
  const popHierarchyTo = useLayoutStore((s) => s.popHierarchyTo);
  const setActiveLayer = useLayoutStore((s) => s.setActiveLayer);
  const [mobileSheet, setMobileSheet] = useState<'none' | 'layers' | 'inspector'>('none');

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      {!zenMode && hierarchyStack.length > 0 && (
        <div className="eda-panel flex items-center gap-1 border-b px-3 py-1 font-mono text-[11px]">
          <button
            type="button"
            onClick={() => {
              const rootName = hierarchyStack[0]?.cellName ?? activeCellName;
              popHierarchyTo(-1);
              setActiveCell(rootName);
            }}
            className="text-sky-400 hover:underline"
          >
            {hierarchyStack[0]?.cellName ?? activeCellName}
          </button>
          {hierarchyStack.map((frame, idx) => (
            <span key={`${frame.instanceId}_${idx}`} className="flex items-center gap-1">
              <ChevronRight className="h-3 w-3 opacity-60" />
              <button
                type="button"
                onClick={() => {
                  const targetCell =
                    idx === hierarchyStack.length - 1
                      ? activeCellName
                      : hierarchyStack[idx + 1]?.cellName;
                  popHierarchyTo(idx);
                  if (targetCell) setActiveCell(targetCell);
                }}
                className="hover:underline"
              >
                {frame.instanceId}
              </button>
            </span>
          ))}
          <ChevronRight className="h-3 w-3 opacity-60" />
          <strong className="text-sky-300">{activeCellName}</strong>
        </div>
      )}

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {!zenMode && (
          <div className="hidden md:flex">
            <LayerPaletteDock />
          </div>
        )}

        <div data-tour="layout-canvas" className="relative flex min-h-0 min-w-0 flex-1">
          <LayoutCanvas />

          {/* Floating translucent frosted tool pill */}
          <div className="pointer-events-none absolute top-6 left-1/2 z-20 max-w-[calc(100%-1rem)] -translate-x-1/2 overflow-x-auto">
            <LayoutToolStrip />
          </div>

          {/* Minimal active-layer & exit switcher in Zen Mode */}
          {zenMode && (
            <div className="pointer-events-none absolute bottom-3 left-3 z-20 flex flex-wrap items-center gap-2">
              <div className="eda-surface pointer-events-auto flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] shadow-2xl backdrop-blur-md">
                <i
                  className="inline-block h-2.5 w-2.5 rounded-[2px]"
                  style={{ backgroundColor: tech.layers[activeLayer].color }}
                />
                <select
                  aria-label="Zen active layer"
                  value={activeLayer}
                  onChange={(e) => {
                    setActiveLayer(e.target.value as typeof activeLayer);
                  }}
                  className="bg-transparent font-mono text-[11px] focus:outline-none"
                >
                  {tech.layerOrder.map((lid) => (
                    <option key={lid} value={lid} className="bg-[#0E1118] text-[#E2E8F0]">
                      {tech.layers[lid].name}
                    </option>
                  ))}
                </select>
                <span className="opacity-40">|</span>
                <button
                  type="button"
                  onClick={() => {
                    setZenMode(false);
                  }}
                  className="text-[10px] text-sky-400 hover:underline"
                >
                  Exit Zen (Esc)
                </button>
              </div>
            </div>
          )}

          {/* Tablet/Mobile bottom drawer toggles */}
          {!zenMode && (
            <div className="absolute right-3 bottom-3 flex gap-1.5 md:hidden">
              <button
                type="button"
                onClick={() => {
                  setMobileSheet((s) => (s === 'layers' ? 'none' : 'layers'));
                }}
                className="eda-surface inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs shadow-lg"
              >
                <Layers className="h-3.5 w-3.5" /> Layers
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileSheet((s) => (s === 'inspector' ? 'none' : 'inspector'));
                }}
                className="eda-surface inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs shadow-lg"
              >
                <Sliders className="h-3.5 w-3.5" /> Inspector
              </button>
            </div>
          )}
        </div>

        {!zenMode && (
          <div className="hidden md:flex">
            <InspectorDock />
          </div>
        )}

        {!zenMode && mobileSheet !== 'none' && (
          <div className="eda-surface absolute inset-x-0 bottom-0 z-30 flex h-64 border-t shadow-2xl md:hidden">
            {mobileSheet === 'layers' ? <LayerPaletteDock /> : <InspectorDock />}
          </div>
        )}
      </div>

      <LayoutDialogs />
    </div>
  );
}
