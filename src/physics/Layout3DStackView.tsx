import { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Maximize2 } from 'lucide-react';
import { getCellBoundingBox, type LayerId } from '../core';
import { useLayoutStore } from '../layout/layoutStore';
import { sharedFlattenCache, useDesignStore } from '../store/designStore';
import { Stack3DControlRail } from './Stack3DControlRail';
import {
  mount3DProcessStack,
  type Built3DStackHandle,
  type CameraPreset,
  type Picked3DShape,
} from './stack3dScene';
import type { MaterialVisualMode } from './techStack';

const CAMERA_PRESETS: ReadonlyArray<{ id: CameraPreset; label: string }> = [
  { id: 'iso', label: 'Iso' },
  { id: 'top', label: 'Top' },
  { id: 'front', label: 'Front' },
  { id: 'side', label: 'Side' },
];

export function Layout3DStackView() {
  const pdkId = useDesignStore((s) => s.pdkId);
  const library = useDesignStore((s) => s.library);
  const tech = useDesignStore((s) => s.tech);
  const activeCellName = useDesignStore((s) => s.activeCellName);
  const toggleLayerVisible = useDesignStore((s) => s.toggleLayerVisible);

  const setCursorWorld = useLayoutStore((s) => s.setCursorWorld);
  const setSelectedItems = useLayoutStore((s) => s.setSelectedItems);

  const cellSpanUm = useMemo(() => {
    const b = getCellBoundingBox(library, activeCellName, sharedFlattenCache);
    return b ? Math.max(b.x2 - b.x1, b.y2 - b.y1) / 1000 : 0;
  }, [library, activeCellName]);

  const [zScale, setZScale] = useState(() => (cellSpanUm > 100 ? 3.5 : 1.5));
  const [explodePct, setExplodePct] = useState(0);
  const [clipXPct, setClipXPct] = useState(100);
  const [clipYPct, setClipYPct] = useState(100);
  const [materialMode, setMaterialMode] = useState<MaterialVisualMode>('eda');
  const [showDielectric, setShowDielectric] = useState(false);
  const [layerOpacities, setLayerOpacities] = useState<Partial<Record<LayerId, number>>>({});
  const [webglError, setWebglError] = useState<string | null>(null);
  const [shapeCount, setShapeCount] = useState(0);
  const [hoveredPick, setHoveredPick] = useState<Picked3DShape | null>(null);
  const [selectedPick, setSelectedPick] = useState<Picked3DShape | null>(null);

  useEffect(() => {
    setZScale(cellSpanUm > 100 ? 3.5 : 1.5);
    setSelectedPick(null);
    setHoveredPick(null);
  }, [activeCellName, cellSpanUm]);

  const mountRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<Built3DStackHandle | null>(null);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const clipRef = useRef({ x: clipXPct, y: clipYPct });
  clipRef.current = { x: clipXPct, y: clipYPct };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    setWebglError(null);
    let handle: Built3DStackHandle;
    try {
      handle = mount3DProcessStack(container, {
        library,
        tech,
        pdkId,
        activeCellName,
        zScale,
        explodeFrac: explodePct / 100,
        materialMode,
        showDielectric,
        layerOpacities,
      });
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'WebGL context unavailable');
      return;
    }
    handleRef.current = handle;
    setShapeCount(handle.shapeCount);
    handle.setClipPercents(clipRef.current.x, clipRef.current.y);

    let rafId = 0;
    const loop = () => {
      handle.renderFrame();
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    const ro = new ResizeObserver(() => {
      handle.resize(container.clientWidth, container.clientHeight);
    });
    ro.observe(container);

    return () => {
      handleRef.current = null;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      handle.dispose();
    };
  }, [
    activeCellName,
    explodePct,
    layerOpacities,
    library,
    materialMode,
    pdkId,
    showDielectric,
    tech,
    zScale,
  ]);

  useEffect(() => {
    handleRef.current?.setClipPercents(clipXPct, clipYPct);
  }, [clipXPct, clipYPct]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT')) return;
      if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        handleRef.current?.applyCameraPreset('fit');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const pickFromClient = (clientX: number, clientY: number): Picked3DShape | null => {
    const handle = handleRef.current;
    if (!handle) return null;
    const rect = handle.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    return handle.pickAtNdc(ndcX, ndcY);
  };

  const activePick = selectedPick ?? hoveredPick;

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <div className="eda-surface flex h-8 shrink-0 items-center justify-between gap-2 border-b px-2.5 text-[11px]">
          <div className="flex items-center gap-2 font-mono">
            <Box className="h-3.5 w-3.5 text-sky-400" />
            <span className="font-semibold text-[var(--vlsi-text)]">{activeCellName}</span>
            <span className="eda-muted hidden sm:inline">({shapeCount} shapes)</span>
          </div>

          <div className="flex items-center gap-1">
            {CAMERA_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  handleRef.current?.applyCameraPreset(p.id);
                }}
                className="eda-input eda-hover h-6 rounded-[2px] border px-2 font-mono text-[10.5px]"
              >
                {p.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                handleRef.current?.applyCameraPreset('fit');
              }}
              title="Fit to cell bounding box (F)"
              className="eda-active-chip inline-flex h-6 items-center gap-1 rounded-[2px] border px-2 font-mono text-[10.5px]"
            >
              <Maximize2 className="h-3 w-3" /> Fit (F)
            </button>
          </div>
        </div>

        <div className="relative min-h-0 flex-1 overflow-hidden">
          <div
            ref={mountRef}
            className="h-full w-full cursor-grab active:cursor-grabbing"
            onPointerDown={(e) => {
              pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
            }}
            onPointerMove={(e) => {
              if (e.buttons !== 0) return;
              const hit = pickFromClient(e.clientX, e.clientY);
              setHoveredPick(hit);
              if (!selectedPick) handleRef.current?.highlightPick(hit);
            }}
            onPointerUp={(e) => {
              const down = pointerDownPosRef.current;
              pointerDownPosRef.current = null;
              if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
              const hit = pickFromClient(e.clientX, e.clientY);
              setSelectedPick(hit);
              handleRef.current?.highlightPick(hit);
              if (hit) {
                setCursorWorld({
                  x: Math.round((hit.rectDbu.x1 + hit.rectDbu.x2) / 2),
                  y: Math.round((hit.rectDbu.y1 + hit.rectDbu.y2) / 2),
                });
                setSelectedItems([{ kind: 'shape', id: hit.shapeId }]);
              }
            }}
            onPointerLeave={() => {
              setHoveredPick(null);
              if (!selectedPick) handleRef.current?.highlightPick(null);
            }}
          />

          {webglError && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#121418]/95 p-6 text-center text-xs text-rose-400">
              3D WebGL Renderer Error: {webglError}
            </div>
          )}

          {!webglError && shapeCount === 0 && (
            <div className="eda-panel pointer-events-none absolute top-2.5 left-2.5 rounded-[2px] border px-2 py-1 text-[11px] text-amber-300">
              Cell &quot;{activeCellName}&quot; has no shapes yet. Draw in Layout or run RTL → GDS.
            </div>
          )}

          {activePick && (
            <div className="eda-panel pointer-events-none absolute bottom-2 left-2 rounded-[2px] border px-2.5 py-1 font-mono text-[10.5px] tabular-nums">
              <span className="font-semibold text-sky-400">{activePick.layerLabel}</span>
              {' · '}
              <span>Net: {activePick.netName ?? '—'}</span>
              {' · '}
              <span>
                XY=({(activePick.rectDbu.x1 / 1000).toFixed(2)},{' '}
                {(activePick.rectDbu.y1 / 1000).toFixed(2)})µm{' '}
                {((activePick.rectDbu.x2 - activePick.rectDbu.x1) / 1000).toFixed(2)}×
                {((activePick.rectDbu.y2 - activePick.rectDbu.y1) / 1000).toFixed(2)}µm
              </span>
              {' · '}
              <span>
                Z={activePick.zMinUm.toFixed(2)}–{activePick.zMaxUm.toFixed(2)}µm
              </span>
            </div>
          )}
        </div>
      </div>

      <Stack3DControlRail
        tech={tech}
        zScale={zScale}
        explodePct={explodePct}
        clipXPct={clipXPct}
        clipYPct={clipYPct}
        materialMode={materialMode}
        showDielectric={showDielectric}
        layerOpacities={layerOpacities}
        onChangeZScale={setZScale}
        onChangeExplode={setExplodePct}
        onChangeClipX={setClipXPct}
        onChangeClipY={setClipYPct}
        onChangeMaterialMode={setMaterialMode}
        onToggleDielectric={() => {
          setShowDielectric((v) => !v);
        }}
        onToggleLayer={toggleLayerVisible}
        onChangeLayerOpacity={(id, op) => {
          setLayerOpacities((prev) => ({ ...prev, [id]: op }));
        }}
      />
    </div>
  );
}
