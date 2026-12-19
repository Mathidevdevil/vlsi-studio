import { useMemo } from 'react';
import { Layers, Share2 } from 'lucide-react';
import { flattenCell, shapeBoundingBox } from '../core';
import { computeWireJunctions } from '../schematic/symbols';
import { SymbolSvg } from '../schematic/SymbolSvg';
import { useSchematicStore } from '../schematic/schematicStore';
import { useDesignStore } from '../store/designStore';

interface RtlOutputPreviewsProps {
  readonly cellName: string;
  readonly onOpenLayout: () => void;
  readonly onOpenSchematic: () => void;
}

export function RtlOutputPreviews({
  cellName,
  onOpenLayout,
  onOpenSchematic,
}: RtlOutputPreviewsProps) {
  const library = useDesignStore((s) => s.library);
  const tech = useDesignStore((s) => s.tech);
  const project = useSchematicStore((s) => s.project);

  const layoutData = useMemo(() => {
    const flat = flattenCell(library, cellName);
    const bbox = flat.bbox ?? { x1: 0, y1: 0, x2: 2000, y2: 2000 };
    const ordered = [...flat.shapes].sort(
      (a, b) => tech.layers[a.shape.layer].drawingOrder - tech.layers[b.shape.layer].drawingOrder,
    );
    return { bbox, shapes: ordered.slice(0, 1500) };
  }, [cellName, library, tech]);

  const schSheet = project.sheets[project.activeSheetName];
  const schBox = useMemo(() => {
    if (!schSheet || schSheet.instances.length === 0) {
      return { x: -100, y: -100, w: 600, h: 400 };
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const inst of schSheet.instances) {
      minX = Math.min(minX, inst.x - 50);
      minY = Math.min(minY, inst.y - 50);
      maxX = Math.max(maxX, inst.x + 50);
      maxY = Math.max(maxY, inst.y + 50);
    }
    for (const w of schSheet.wires) {
      minX = Math.min(minX, w.x1, w.x2);
      minY = Math.min(minY, w.y1, w.y2);
      maxX = Math.max(maxX, w.x1, w.x2);
      maxY = Math.max(maxY, w.y1, w.y2);
    }
    return {
      x: minX - 30,
      y: minY - 30,
      w: Math.max(240, maxX - minX + 60),
      h: Math.max(180, maxY - minY + 60),
    };
  }, [schSheet]);

  const lw = Math.max(200, layoutData.bbox.x2 - layoutData.bbox.x1);
  const lh = Math.max(200, layoutData.bbox.y2 - layoutData.bbox.y1);

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="eda-card p-2.5">
        <div className="mb-1.5 flex items-center justify-between text-[11px]">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <Layers className="h-3.5 w-3.5 text-emerald-400" />
            Layout Preview ({cellName})
          </span>
          <button
            type="button"
            onClick={onOpenLayout}
            className="font-medium text-emerald-400 hover:underline"
          >
            Open Editor
          </button>
        </div>
        <svg
          viewBox={`${layoutData.bbox.x1 - 150} ${-layoutData.bbox.y2 - 150} ${lw + 300} ${lh + 300}`}
          className="h-36 w-full rounded-lg bg-[#05070c] ring-1 ring-white/5"
          aria-label={`${cellName} layout preview`}
        >
          {layoutData.shapes.map((fs, idx) => {
            const color = tech.layers[fs.shape.layer].color;
            if (fs.shape.kind === 'rect') {
              const b = shapeBoundingBox(fs.shape);
              return (
                <rect
                  key={`${fs.shape.id}_${idx}`}
                  x={b.x1}
                  y={-b.y2}
                  width={b.x2 - b.x1}
                  height={b.y2 - b.y1}
                  fill={color}
                  fillOpacity={0.55}
                  stroke={color}
                  strokeWidth={22}
                />
              );
            }
            const pts = fs.shape.polygon.points.map((p) => `${p.x},${-p.y}`).join(' ');
            return (
              <polygon
                key={`${fs.shape.id}_${idx}`}
                points={pts}
                fill={color}
                fillOpacity={0.55}
                stroke={color}
                strokeWidth={22}
              />
            );
          })}
        </svg>
      </div>

      <div className="eda-card p-2.5">
        <div className="mb-1.5 flex items-center justify-between text-[11px]">
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <Share2 className="h-3.5 w-3.5 text-sky-400" />
            Schematic Preview ({project.activeSheetName})
          </span>
          <button
            type="button"
            onClick={onOpenSchematic}
            className="font-medium text-sky-400 hover:underline"
          >
            Open Editor
          </button>
        </div>
        <svg
          viewBox={`${schBox.x} ${schBox.y} ${schBox.w} ${schBox.h}`}
          className="h-36 w-full rounded-lg bg-[#05070c] ring-1 ring-white/5"
          aria-label={`${project.activeSheetName} schematic preview`}
        >
          {schSheet?.wires.map((w) => (
            <line
              key={w.id}
              x1={w.x1}
              y1={w.y1}
              x2={w.x2}
              y2={w.y2}
              stroke="#38bdf8"
              strokeWidth={2.2}
            />
          ))}
          {schSheet &&
            computeWireJunctions(schSheet).map((j, idx) => (
              <circle key={`j_${idx}`} cx={j.x} cy={j.y} r={3.5} fill="#22c55e" />
            ))}
          {schSheet?.instances.map((inst) => (
            <SymbolSvg
              key={inst.id}
              inst={inst}
              selected={false}
              customSymbols={project.customSymbols}
            />
          ))}
        </svg>
      </div>
    </div>
  );
}
