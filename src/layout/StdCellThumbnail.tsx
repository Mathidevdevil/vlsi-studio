import { shapeBoundingBox, type Cell, type TechFile } from '../core';

interface StdCellThumbnailProps {
  readonly cell: Cell;
  readonly tech: TechFile;
}

export function StdCellThumbnail({ cell, tech }: StdCellThumbnailProps) {
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  for (const s of cell.shapes) {
    const b = shapeBoundingBox(s);
    if (b.x1 < x1) x1 = b.x1;
    if (b.y1 < y1) y1 = b.y1;
    if (b.x2 > x2) x2 = b.x2;
    if (b.y2 > y2) y2 = b.y2;
  }
  if (!Number.isFinite(x1)) {
    return (
      <div className="flex h-16 w-full items-center justify-center rounded border border-slate-700/50 text-[10px] text-slate-500">
        Empty
      </div>
    );
  }
  const w = Math.max(100, x2 - x1);
  const h = Math.max(100, y2 - y1);
  const ordered = [...cell.shapes].sort(
    (a, b) => tech.layers[a.layer].drawingOrder - tech.layers[b.layer].drawingOrder,
  );

  return (
    <svg
      viewBox={`${x1 - 100} ${-y2 - 100} ${w + 200} ${h + 200}`}
      className="h-16 w-full rounded bg-slate-950/90"
      aria-label={`${cell.name} thumbnail`}
    >
      {ordered.map((s) => {
        const color = tech.layers[s.layer].color;
        if (s.kind === 'rect') {
          return (
            <rect
              key={s.id}
              x={s.rect.x1}
              y={-s.rect.y2}
              width={s.rect.x2 - s.rect.x1}
              height={s.rect.y2 - s.rect.y1}
              fill={color}
              fillOpacity={0.55}
              stroke={color}
              strokeWidth={18}
            />
          );
        }
        const pts = s.polygon.points.map((p) => `${p.x},${-p.y}`).join(' ');
        return (
          <polygon
            key={s.id}
            points={pts}
            fill={color}
            fillOpacity={0.55}
            stroke={color}
            strokeWidth={18}
          />
        );
      })}
    </svg>
  );
}
