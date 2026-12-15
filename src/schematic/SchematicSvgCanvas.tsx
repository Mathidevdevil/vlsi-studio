import { useEffect, useRef, useState } from 'react';
import { SCHEMATIC_GRID } from './symbols';
import { SymbolSvg } from './SymbolSvg';
import type { SchematicProject, SchematicSheet } from './types';
import type { SchematicTool } from './schematicStore';
import {
  normalizeSchRect,
  type SchRect,
  type SchScreenSize,
  type SchematicCamera,
} from './viewport';

interface SchematicSvgCanvasProps {
  readonly project: SchematicProject;
  readonly sheet: SchematicSheet | undefined;
  readonly activeTool: SchematicTool;
  readonly selectedIds: readonly string[];
  readonly highlightedNet: string | null;
  readonly wireNetMap: Readonly<Record<string, string>>;
  readonly junctions: ReadonlyArray<{ x: number; y: number }>;
  readonly camera: SchematicCamera;
  readonly wireStart: { x: number; y: number } | null;
  readonly cursorPt: { x: number; y: number };
  readonly cursorVisible: boolean;
  readonly movingPositions: Readonly<Record<string, { x: number; y: number }>>;
  readonly marqueeRect: SchRect | null;
  readonly spaceDown: boolean;
  readonly isPanning: boolean;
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
  highlightedNet,
  wireNetMap,
  junctions,
  camera,
  wireStart,
  cursorPt,
  cursorVisible,
  movingPositions,
  marqueeRect,
  spaceDown,
  isPanning,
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

  const safeZoom = Math.max(0.2, camera.zoom);
  const invZ = 1 / safeZoom;
  const visLeft = Math.floor((-camera.panX / safeZoom - 1000) / SCHEMATIC_GRID) * SCHEMATIC_GRID;
  const visTop = Math.floor((-camera.panY / safeZoom - 1000) / SCHEMATIC_GRID) * SCHEMATIC_GRID;
  const visW = Math.ceil(size.width / safeZoom) + 2000;
  const visH = Math.ceil(size.height / safeZoom) + 2000;

  const cursorClass = isPanning
    ? 'cursor-grabbing'
    : spaceDown
      ? 'cursor-grab'
      : activeTool === 'select'
        ? 'cursor-default'
        : 'cursor-crosshair';

  const normMarquee = marqueeRect
    ? normalizeSchRect(marqueeRect.x1, marqueeRect.y1, marqueeRect.x2, marqueeRect.y2)
    : null;

  return (
    <div
      ref={containerRef}
      className="relative flex h-full w-full min-h-[300px] overflow-hidden border-0 bg-slate-950 p-0 select-none md:col-span-7"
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
          <rect x={visLeft} y={visTop} width={visW} height={visH} fill="url(#schGrid)" />

          {sheet?.wires.map((w) => {
            const isSel = selectedIds.includes(w.id);
            const isHl = Boolean(highlightedNet && wireNetMap[w.id] === highlightedNet);
            return (
              <line
                key={w.id}
                x1={w.x1}
                y1={w.y1}
                x2={w.x2}
                y2={w.y2}
                stroke={isHl ? '#fde047' : isSel ? '#38bdf8' : '#22c55e'}
                strokeWidth={(isSel || isHl ? 3 : 2) * Math.min(1.5, Math.max(0.75, invZ))}
                strokeLinecap="round"
              />
            );
          })}

          {junctions.map((j, i) => (
            <circle key={i} cx={j.x} cy={j.y} r={3.5} fill="#22c55e" />
          ))}

          {sheet?.instances.map((inst) => {
            const pos = movingPositions[inst.id];
            const disp = pos ? { ...inst, x: pos.x, y: pos.y } : inst;
            return (
              <SymbolSvg
                key={inst.id}
                inst={disp}
                selected={selectedIds.includes(inst.id)}
                customSymbols={project.customSymbols}
              />
            );
          })}

          {sheet?.labels.map((lbl) => {
            const isSel = selectedIds.includes(lbl.id);
            const isHl = highlightedNet === lbl.name;
            return (
              <text
                key={lbl.id}
                x={lbl.x + 4}
                y={lbl.y - 4}
                fill={isSel ? '#38bdf8' : isHl ? '#facc15' : '#fde047'}
                fontSize={12}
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
              fill="rgba(56, 189, 248, 0.12)"
              stroke="#38bdf8"
              strokeDasharray={`${4 * invZ} ${3 * invZ}`}
              strokeWidth={1.2 * invZ}
            />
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
              <circle cx={cursorPt.x} cy={cursorPt.y} r={3.5 * invZ} fill="#38bdf8" />
            </g>
          )}
        </g>
      </svg>

      <div className="pointer-events-none absolute right-2 bottom-1.5 rounded bg-slate-950/80 px-2 py-0.5 font-mono text-[10px] tabular-nums text-slate-400">
        {cursorPt.x}, {cursorPt.y} · {Math.round(camera.zoom * 100)}%
      </div>
    </div>
  );
}
