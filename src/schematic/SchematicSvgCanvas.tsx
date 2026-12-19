import { useEffect, useRef, useState } from 'react';
import { SchematicMinimap } from './SchematicMinimap';
import { SCHEMATIC_GRID } from './symbols';
import { SymbolSvg } from './SymbolSvg';
import type { SchematicProject, SchematicSheet } from './types';
import type { SchematicTool } from './schematicStore';
import {
  SCH_LOD_DETAIL_ZOOM,
  SCH_MIN_ZOOM,
  normalizeSchRect,
  type SchHitResult,
  type SchRect,
  type SchScreenSize,
  type SchematicCamera,
  type SnappedSchPin,
} from './viewport';

interface SchematicSvgCanvasProps {
  readonly project: SchematicProject;
  readonly sheet: SchematicSheet | undefined;
  readonly activeTool: SchematicTool;
  readonly selectedIds: readonly string[];
  readonly hoveredHit: SchHitResult | null;
  readonly highlightedNet: string | null;
  readonly wireNetMap: Readonly<Record<string, string>>;
  readonly junctions: ReadonlyArray<{ x: number; y: number }>;
  readonly camera: SchematicCamera;
  readonly wireStart: { x: number; y: number } | null;
  readonly cursorPt: { x: number; y: number };
  readonly snappedPin: SnappedSchPin | null;
  readonly cursorVisible: boolean;
  readonly movingPositions: Readonly<Record<string, { x: number; y: number }>>;
  readonly marqueeRect: SchRect | null;
  readonly spaceDown: boolean;
  readonly isPanning: boolean;
  readonly minimapOpen: boolean;
  readonly onPanToWorld: (wx: number, wy: number) => void;
  readonly onSvgRef: (el: SVGSVGElement | null) => void;
  readonly onContainerResize: (size: SchScreenSize) => void;
  readonly onWheelZoom: (
    cssX: number,
    cssY: number,
    deltaY: number,
    deltaMode: number,
    ctrlKey: boolean,
  ) => void;
  readonly onPointerDown: (e: React.PointerEvent<SVGSVGElement>) => void;
  readonly onPointerMove: (e: React.PointerEvent<SVGSVGElement>) => void;
  readonly onPointerUp: (e: React.PointerEvent<SVGSVGElement>) => void;
  readonly onPointerCancel: (e: React.PointerEvent<SVGSVGElement>) => void;
  readonly onLostPointerCapture: () => void;
  readonly onPointerLeave: () => void;
}

export function SchematicSvgCanvas({
  project,
  sheet,
  activeTool,
  selectedIds,
  hoveredHit,
  highlightedNet,
  wireNetMap,
  junctions,
  camera,
  wireStart,
  cursorPt,
  snappedPin,
  cursorVisible,
  movingPositions,
  marqueeRect,
  spaceDown,
  isPanning,
  minimapOpen,
  onPanToWorld,
  onSvgRef,
  onContainerResize,
  onWheelZoom,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  onLostPointerCapture,
  onPointerLeave,
}: SchematicSvgCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [size, setSize] = useState<SchScreenSize>({ width: 800, height: 600 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const target = svgRef.current ?? el;
      const rect = target.getBoundingClientRect();
      const next: SchScreenSize = {
        width: Math.max(1, rect.width),
        height: Math.max(1, rect.height),
      };
      setSize((prev) => (prev.width === next.width && prev.height === next.height ? prev : next));
      onContainerResize(next);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [onContainerResize]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = svg.getBoundingClientRect();
      onWheelZoom(e.clientX - rect.left, e.clientY - rect.top, e.deltaY, e.deltaMode, e.ctrlKey);
    };
    svg.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      svg.removeEventListener('wheel', handleWheel);
    };
  }, [onWheelZoom]);

  const safeZoom = Math.max(SCH_MIN_ZOOM, camera.zoom);
  const invZ = 1 / safeZoom;
  const showDetail = camera.zoom >= SCH_LOD_DETAIL_ZOOM;
  const visLeft = Math.floor((-camera.panX / safeZoom - 1000) / SCHEMATIC_GRID) * SCHEMATIC_GRID;
  const visTop = Math.floor((-camera.panY / safeZoom - 1000) / SCHEMATIC_GRID) * SCHEMATIC_GRID;
  const visW = Math.ceil(size.width / safeZoom) + 2000;
  const visH = Math.ceil(size.height / safeZoom) + 2000;

  const cursorClass = isPanning
    ? 'cursor-grabbing'
    : spaceDown
      ? 'cursor-grab'
      : activeTool === 'zoombox'
        ? 'cursor-zoom-in'
        : activeTool === 'select'
          ? 'cursor-default'
          : 'cursor-crosshair';

  const normMarquee = marqueeRect
    ? normalizeSchRect(marqueeRect.x1, marqueeRect.y1, marqueeRect.x2, marqueeRect.y2)
    : null;

  return (
    <div
      ref={containerRef}
      style={{ backgroundColor: 'var(--vlsi-canvas)' }}
      className="relative flex h-full w-full min-h-[300px] overflow-hidden border-0 p-0 select-none md:col-span-7"
    >
      <svg
        ref={(el) => {
          svgRef.current = el;
          onSvgRef(el);
        }}
        data-tour="schematic-canvas"
        className={`block h-full w-full touch-none select-none ${cursorClass}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
        onLostPointerCapture={onLostPointerCapture}
        onPointerLeave={onPointerLeave}
        onContextMenu={(e) => {
          if (isPanning) e.preventDefault();
        }}
      >
        <defs>
          <pattern
            id="schGrid"
            width={SCHEMATIC_GRID}
            height={SCHEMATIC_GRID}
            patternUnits="userSpaceOnUse"
          >
            <circle cx={1} cy={1} r={0.9} fill="#334155" />
          </pattern>
        </defs>
        <g transform={`translate(${camera.panX}, ${camera.panY}) scale(${camera.zoom})`}>
          {showDetail && (
            <rect x={visLeft} y={visTop} width={visW} height={visH} fill="url(#schGrid)" />
          )}

          {sheet?.wires.map((w) => {
            const isSel = selectedIds.includes(w.id);
            const isHov = hoveredHit?.kind === 'wire' && hoveredHit.id === w.id;
            const isHl = Boolean(highlightedNet && wireNetMap[w.id] === highlightedNet);
            return (
              <line
                key={w.id}
                x1={w.x1}
                y1={w.y1}
                x2={w.x2}
                y2={w.y2}
                stroke={isHl ? '#fde047' : isSel ? '#38bdf8' : isHov ? '#7dd3fc' : '#22c55e'}
                strokeWidth={
                  (isSel || isHl ? 2.5 : isHov ? 2.2 : 1.75) * Math.min(4.0, Math.max(0.75, invZ))
                }
                strokeLinecap="round"
              />
            );
          })}

          {showDetail &&
            junctions.map((j, i) => <circle key={i} cx={j.x} cy={j.y} r={3.5} fill="#22c55e" />)}

          {sheet?.instances.map((inst) => {
            const pos = movingPositions[inst.id];
            const disp = pos ? { ...inst, x: pos.x, y: pos.y } : inst;
            return (
              <SymbolSvg
                key={inst.id}
                inst={disp}
                selected={selectedIds.includes(inst.id)}
                hovered={hoveredHit?.kind === 'instance' && hoveredHit.id === inst.id}
                showDetail={showDetail}
                customSymbols={project.customSymbols}
              />
            );
          })}

          {sheet?.labels.map((lbl) => {
            const isSel = selectedIds.includes(lbl.id);
            const isHl = highlightedNet === lbl.name;
            if (!showDetail && !isSel && !isHl) return null;
            return (
              <text
                key={lbl.id}
                x={lbl.x + 4}
                y={lbl.y - 4}
                fill={isSel ? '#38bdf8' : isHl ? '#facc15' : '#fde047'}
                fontSize={showDetail ? 12 : 11 * invZ}
                fontWeight={isSel || isHl ? 700 : 500}
                className="font-mono"
              >
                {lbl.name}
              </text>
            );
          })}

          {wireStart && (
            <polyline
              points={`${wireStart.x},${wireStart.y} ${cursorPt.x},${wireStart.y} ${cursorPt.x},${cursorPt.y}`}
              fill="none"
              stroke="#38bdf8"
              strokeDasharray="4 4"
              strokeWidth={2 * invZ}
            />
          )}

          {normMarquee && (
            <rect
              x={normMarquee.x1}
              y={normMarquee.y1}
              width={normMarquee.x2 - normMarquee.x1}
              height={normMarquee.y2 - normMarquee.y1}
              fill={
                activeTool === 'zoombox' ? 'rgba(250, 204, 21, 0.12)' : 'rgba(56, 189, 248, 0.12)'
              }
              stroke={activeTool === 'zoombox' ? '#facc15' : '#38bdf8'}
              strokeDasharray={`${4 * invZ} ${3 * invZ}`}
              strokeWidth={1.2 * invZ}
            />
          )}

          {snappedPin && (
            <g className="pointer-events-none">
              <circle
                cx={snappedPin.x}
                cy={snappedPin.y}
                r={7 * invZ}
                fill="rgba(34, 197, 94, 0.16)"
                stroke="#22c55e"
                strokeWidth={1.6 * invZ}
              />
              <text
                x={snappedPin.x + 8 * invZ}
                y={snappedPin.y - 6 * invZ}
                fill="#4ade80"
                fontSize={10 * invZ}
                className="font-mono font-semibold"
              >
                {snappedPin.refDes}.{snappedPin.pinName}
              </text>
            </g>
          )}

          {cursorVisible && (
            <g className="pointer-events-none">
              <line
                x1={visLeft}
                y1={cursorPt.y}
                x2={visLeft + visW}
                y2={cursorPt.y}
                stroke="rgba(56, 189, 248, 0.25)"
                strokeWidth={invZ}
              />
              <line
                x1={cursorPt.x}
                y1={visTop}
                x2={cursorPt.x}
                y2={visTop + visH}
                stroke="rgba(56, 189, 248, 0.25)"
                strokeWidth={invZ}
              />
              <circle cx={cursorPt.x} cy={cursorPt.y} r={3.2 * invZ} fill="#38bdf8" />
            </g>
          )}
        </g>
      </svg>

      {minimapOpen && (
        <SchematicMinimap
          sheet={sheet}
          customSymbols={project.customSymbols}
          selectedIds={selectedIds}
          camera={camera}
          canvasSize={size}
          onPanToWorld={onPanToWorld}
        />
      )}

      <div className="eda-panel pointer-events-none absolute right-2 bottom-2 rounded-[2px] border px-1.5 py-0.5 font-mono text-[10px] tabular-nums">
        {cursorPt.x}, {cursorPt.y}
        {snappedPin ? ` · ${snappedPin.refDes}.${snappedPin.pinName}` : ''} ·{' '}
        {Math.round(camera.zoom * 100)}%
      </div>
    </div>
  );
}
