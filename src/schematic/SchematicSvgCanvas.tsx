import { SCHEMATIC_GRID } from './symbols';
import { SymbolSvg } from './SymbolSvg';
import type { SchematicInstance, SchematicProject, SchematicSheet } from './types';
import type { SchematicTool } from './schematicStore';

interface SchematicSvgCanvasProps {
  readonly project: SchematicProject;
  readonly sheet: SchematicSheet | undefined;
  readonly activeTool: SchematicTool;
  readonly selectedIds: readonly string[];
  readonly highlightedNet: string | null;
  readonly wireNetMap: Readonly<Record<string, string>>;
  readonly junctions: ReadonlyArray<{ x: number; y: number }>;
  readonly pan: { x: number; y: number; zoom: number };
  readonly wireStart: { x: number; y: number } | null;
  readonly cursorPt: { x: number; y: number };
  readonly dragOffset: { id: string; x: number; y: number } | null;
  readonly onSvgMouseDown: (e: React.MouseEvent<SVGSVGElement>) => void;
  readonly onSvgMouseMove: (e: React.MouseEvent<SVGSVGElement>) => void;
  readonly onSvgMouseUp: () => void;
  readonly onSvgWheel: (e: React.WheelEvent<SVGSVGElement>) => void;
  readonly onSelectWireOrLabel: (id: string) => void;
  readonly onStartMoveInstance: (e: React.MouseEvent, inst: SchematicInstance) => void;
}

export function SchematicSvgCanvas({
  project,
  sheet,
  activeTool,
  selectedIds,
  highlightedNet,
  wireNetMap,
  junctions,
  pan,
  wireStart,
  cursorPt,
  dragOffset,
  onSvgMouseDown,
  onSvgMouseMove,
  onSvgMouseUp,
  onSvgWheel,
  onSelectWireOrLabel,
  onStartMoveInstance,
}: SchematicSvgCanvasProps) {
  return (
    <div className="relative min-h-[300px] bg-slate-950 md:col-span-7">
      <svg
        data-tour="schematic-canvas"
        className="h-full w-full"
        onMouseDown={onSvgMouseDown}
        onMouseMove={onSvgMouseMove}
        onMouseUp={onSvgMouseUp}
        onWheel={onSvgWheel}
      >
        <defs>
          <pattern
            id="schGrid"
            width={SCHEMATIC_GRID}
            height={SCHEMATIC_GRID}
            patternUnits="userSpaceOnUse"
          >
            <circle cx={1} cy={1} r={0.8} fill="#334155" />
          </pattern>
        </defs>
        <g transform={`translate(${pan.x}, ${pan.y}) scale(${pan.zoom})`}>
          <rect x={-2000} y={-2000} width={5000} height={5000} fill="url(#schGrid)" />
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
                strokeWidth={isSel || isHl ? 3 : 2}
                onMouseDown={(e) => {
                  if (activeTool === 'wire' || activeTool === 'label' || activeTool === 'place') {
                    return;
                  }
                  e.stopPropagation();
                  onSelectWireOrLabel(w.id);
                }}
              />
            );
          })}
          {junctions.map((j, i) => (
            <circle key={i} cx={j.x} cy={j.y} r={3.5} fill="#22c55e" />
          ))}
          {sheet?.instances.map((inst) => {
            const disp =
              dragOffset?.id === inst.id ? { ...inst, x: dragOffset.x, y: dragOffset.y } : inst;
            return (
              <SymbolSvg
                key={inst.id}
                inst={disp}
                selected={selectedIds.includes(inst.id)}
                customSymbols={project.customSymbols}
                onMouseDown={(e) => {
                  onStartMoveInstance(e, inst);
                }}
              />
            );
          })}
          {sheet?.labels.map((lbl) => (
            <text
              key={lbl.id}
              x={lbl.x + 4}
              y={lbl.y - 4}
              fill="#fde047"
              fontSize={12}
              className="cursor-pointer font-mono"
              onMouseDown={(e) => {
                if (activeTool === 'wire' || activeTool === 'label' || activeTool === 'place') {
                  return;
                }
                e.stopPropagation();
                onSelectWireOrLabel(lbl.id);
              }}
            >
              {lbl.name}
            </text>
          ))}
          {wireStart && (
            <line
              x1={wireStart.x}
              y1={wireStart.y}
              x2={cursorPt.x}
              y2={cursorPt.y}
              stroke="#38bdf8"
              strokeDasharray="4 4"
              strokeWidth={2}
            />
          )}
        </g>
      </svg>
    </div>
  );
}
