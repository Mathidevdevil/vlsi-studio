import {
  CircleDot,
  Combine,
  Crosshair,
  Eraser,
  Maximize2,
  MousePointer,
  Redo2,
  Route,
  Ruler,
  Scissors,
  Square,
  Tag,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getCellBoundingBox } from '../core/flatten';
import { mergeSelectedSameLayer } from '../layout/actions';
import { useLayoutStore, type LayoutTool } from '../layout/layoutStore';
import { fitToBBox, zoomAt } from '../layout/viewport';
import { sharedFlattenCache, useDesignStore } from '../store/designStore';

const EDIT_TOOLS: ReadonlyArray<{
  id: LayoutTool;
  label: string;
  key: string;
  tour?: string;
  icon: typeof MousePointer;
}> = [
  {
    id: 'select',
    label: 'Select / Move / Resize',
    key: 'S',
    tour: 'tool-select',
    icon: MousePointer,
  },
  { id: 'erase', label: 'Erase', key: 'E', icon: Eraser },
  { id: 'cut', label: 'Cut Rect', key: 'C', icon: Scissors },
];

const DRAW_TOOLS: ReadonlyArray<{
  id: LayoutTool;
  label: string;
  key: string;
  tour?: string;
  icon: typeof MousePointer;
}> = [
  { id: 'rect', label: 'Draw Rect', key: 'D', tour: 'tool-rect', icon: Square },
  { id: 'path', label: 'Orthogonal Wire', key: 'W', tour: 'tool-path', icon: Route },
  { id: 'via', label: 'Place Via/Contact', key: 'O', icon: CircleDot },
  { id: 'label', label: 'Label / Port', key: 'L', tour: 'tool-label', icon: Tag },
];

const MEASURE_TOOLS: ReadonlyArray<{
  id: LayoutTool;
  label: string;
  key: string;
  tour?: string;
  icon: typeof MousePointer;
}> = [
  { id: 'probe', label: 'Probe Net', key: 'P', icon: Crosshair },
  { id: 'ruler', label: 'Ruler Measure', key: 'R', tour: 'tool-ruler', icon: Ruler },
];

export function LayoutToolStrip() {
  const library = useDesignStore((s) => s.library);
  const activeCellName = useDesignStore((s) => s.activeCellName);
  const canUndo = useDesignStore((s) => s.canUndo);
  const canRedo = useDesignStore((s) => s.canRedo);
  const undo = useDesignStore((s) => s.undo);
  const redo = useDesignStore((s) => s.redo);

  const activeTool = useLayoutStore((s) => s.activeTool);
  const pathWidthDbu = useLayoutStore((s) => s.pathWidthDbu);
  const rulers = useLayoutStore((s) => s.rulers);
  const viewport = useLayoutStore((s) => s.viewport);
  const canvasSize = useLayoutStore((s) => s.canvasSize);
  const setTool = useLayoutStore((s) => s.setTool);
  const setPathWidthDbu = useLayoutStore((s) => s.setPathWidthDbu);
  const setViewport = useLayoutStore((s) => s.setViewport);
  const clearRulers = useLayoutStore((s) => s.clearRulers);

  const zoomStep = (factor: number) => {
    setViewport(
      zoomAt(viewport, canvasSize, { x: canvasSize.width / 2, y: canvasSize.height / 2 }, factor),
    );
  };

  const handleFit = () => {
    const bbox = getCellBoundingBox(library, activeCellName, sharedFlattenCache);
    setViewport(fitToBBox(bbox, canvasSize));
  };

  const renderToolBtn = ({ id, label, key, tour, icon: Icon }: (typeof EDIT_TOOLS)[number]) => (
    <button
      key={id}
      type="button"
      data-tour={tour}
      aria-label={`${label} (${key})`}
      title={`${label} (${key})`}
      onClick={() => {
        setTool(id);
      }}
      className={`inline-flex h-6 w-6 items-center justify-center rounded-[2px] border border-transparent ${
        activeTool === id ? 'eda-active-chip' : 'eda-muted eda-hover hover:text-[var(--vlsi-text)]'
      }`}
    >
      <Icon className="h-3.5 w-3.5" />
    </button>
  );

  return (
    <div className="eda-panel pointer-events-auto inline-flex flex-nowrap items-center gap-0.5 rounded-[3px] border px-1.5 py-0.5 text-xs">
      {/* Edit group */}
      {EDIT_TOOLS.map(renderToolBtn)}
      <button
        type="button"
        onClick={mergeSelectedSameLayer}
        title="Merge Selected Shapes (M)"
        aria-label="Merge Selected (M)"
        className="eda-hover inline-flex h-6 w-6 items-center justify-center rounded-[2px] opacity-80 hover:opacity-100"
      >
        <Combine className="h-3.5 w-3.5" />
      </button>

      <div className="mx-1 h-4 w-px bg-[var(--vlsi-border)]" />

      {/* Draw group */}
      {DRAW_TOOLS.map(renderToolBtn)}
      {activeTool === 'path' && (
        <label className="eda-input ml-0.5 inline-flex h-6 items-center gap-1 rounded-[2px] border px-1.5 font-mono text-[10px]">
          <span className="opacity-65">W</span>
          <input
            type="number"
            step={10}
            min={10}
            value={pathWidthDbu}
            onChange={(e) => {
              setPathWidthDbu(Number(e.target.value));
            }}
            className="w-12 bg-transparent font-mono focus:outline-none"
          />
          <span className="opacity-50">nm</span>
        </label>
      )}

      <div className="mx-1 h-4 w-px bg-[var(--vlsi-border)]" />

      {/* Measure group */}
      {MEASURE_TOOLS.map(renderToolBtn)}
      {rulers.length > 0 && (
        <button
          type="button"
          onClick={clearRulers}
          title="Clear Rulers"
          className="eda-hover h-6 rounded-[2px] px-1.5 font-mono text-[10px] opacity-80 hover:opacity-100"
        >
          Clr
        </button>
      )}

      <div className="mx-1 h-4 w-px bg-[var(--vlsi-border)]" />

      {/* Undo / Redo / Zoom / Fit group */}
      <button
        type="button"
        disabled={!canUndo}
        onClick={undo}
        title="Undo (Ctrl+Z)"
        aria-label="Undo"
        className="eda-hover inline-flex h-6 w-6 items-center justify-center rounded-[2px] opacity-80 hover:opacity-100 disabled:opacity-30"
      >
        <Undo2 className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        disabled={!canRedo}
        onClick={redo}
        title="Redo (Ctrl+Y)"
        aria-label="Redo"
        className="eda-hover inline-flex h-6 w-6 items-center justify-center rounded-[2px] opacity-80 hover:opacity-100 disabled:opacity-30"
      >
        <Redo2 className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={() => {
          zoomStep(1 / 1.25);
        }}
        title="Zoom Out"
        aria-label="Zoom Out"
        className="eda-hover inline-flex h-6 w-6 items-center justify-center rounded-[2px] opacity-80 hover:opacity-100"
      >
        <ZoomOut className="h-3.5 w-3.5" />
      </button>
      <span className="min-w-[40px] text-center font-mono text-[10.5px] tabular-nums opacity-85">
        {Math.round(viewport.scale * 1000)}%
      </span>
      <button
        type="button"
        onClick={() => {
          zoomStep(1.25);
        }}
        title="Zoom In"
        aria-label="Zoom In"
        className="eda-hover inline-flex h-6 w-6 items-center justify-center rounded-[2px] opacity-80 hover:opacity-100"
      >
        <ZoomIn className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={handleFit}
        title="Fit to View (F)"
        aria-label="Fit to View"
        className="eda-hover inline-flex h-6 items-center gap-1 rounded-[2px] px-1.5 font-mono text-[10.5px] opacity-85 hover:opacity-100"
      >
        <Maximize2 className="h-3 w-3" />
        Fit
      </button>
    </div>
  );
}
