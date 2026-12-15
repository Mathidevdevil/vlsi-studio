import {
  Copy,
  Download,
  FilePlus2,
  FlipVertical,
  FolderOpen,
  Maximize2,
  MousePointer,
  PlusSquare,
  Redo2,
  RotateCw,
  Spline,
  Tag,
  Undo2,
} from 'lucide-react';
import type { SchematicTool } from './schematicStore';
import type { SchematicProject } from './types';

interface SchematicToolbarProps {
  readonly project: SchematicProject;
  readonly activeTool: SchematicTool;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly onSetTool: (tool: SchematicTool) => void;
  readonly onClearWire: () => void;
  readonly onRotate: () => void;
  readonly onMirror: () => void;
  readonly onCopy: () => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onFitView: () => void;
  readonly onSelectSheet: (name: string) => void;
  readonly onNewSheet: () => void;
  readonly onCreateSymbol: () => void;
  readonly onExportJson: () => void;
  readonly onImportJson: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

export function SchematicToolbar(props: SchematicToolbarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={() => {
            props.onSetTool('select');
          }}
          className={`inline-flex items-center gap-1 rounded px-2 py-1 ${props.activeTool === 'select' ? 'bg-blue-600 text-white' : 'hover:bg-slate-800'}`}
        >
          <MousePointer className="h-3.5 w-3.5" /> Select
        </button>
        <button
          type="button"
          onClick={() => {
            props.onSetTool('wire');
            props.onClearWire();
          }}
          className={`inline-flex items-center gap-1 rounded px-2 py-1 ${props.activeTool === 'wire' ? 'bg-blue-600 text-white' : 'hover:bg-slate-800'}`}
        >
          <Spline className="h-3.5 w-3.5" /> Wire
        </button>
        <button
          type="button"
          onClick={() => {
            props.onSetTool('label');
          }}
          className={`inline-flex items-center gap-1 rounded px-2 py-1 ${props.activeTool === 'label' ? 'bg-blue-600 text-white' : 'hover:bg-slate-800'}`}
        >
          <Tag className="h-3.5 w-3.5" /> Label
        </button>
        <button
          type="button"
          onClick={props.onRotate}
          title="Rotate 90°"
          className="rounded border border-slate-700 p-1 hover:bg-slate-800"
        >
          <RotateCw className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={props.onMirror}
          title="Mirror"
          className="rounded border border-slate-700 p-1 hover:bg-slate-800"
        >
          <FlipVertical className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={props.onCopy}
          title="Duplicate"
          className="rounded border border-slate-700 p-1 hover:bg-slate-800"
        >
          <Copy className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={!props.canUndo}
          onClick={props.onUndo}
          className="rounded border border-slate-700 p-1 disabled:opacity-40"
        >
          <Undo2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={!props.canRedo}
          onClick={props.onRedo}
          className="rounded border border-slate-700 p-1 disabled:opacity-40"
        >
          <Redo2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={props.onFitView}
          title="Fit schematic to view (F)"
          className="inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-1 hover:bg-slate-800"
        >
          <Maximize2 className="h-3.5 w-3.5" /> Fit
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <select
          value={props.project.activeSheetName}
          onChange={(e) => {
            props.onSelectSheet(e.target.value);
          }}
          aria-label="Active schematic sheet"
          className="rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono"
        >
          {Object.keys(props.project.sheets).map((nm) => (
            <option key={nm} value={nm}>
              {nm}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={props.onNewSheet}
          title="New Sheet"
          className="rounded border border-slate-700 p-1 hover:bg-slate-800"
        >
          <FilePlus2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={props.onCreateSymbol}
          title="Create Subcircuit Symbol"
          className="inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-1 hover:bg-slate-800"
        >
          <PlusSquare className="h-3.5 w-3.5" /> Symbol
        </button>
        <button
          type="button"
          onClick={props.onExportJson}
          className="inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-1 hover:bg-slate-800"
        >
          <Download className="h-3.5 w-3.5" /> JSON
        </button>
        <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-700 px-2 py-1 hover:bg-slate-800">
          <FolderOpen className="h-3.5 w-3.5" /> Open
          <input type="file" accept=".json" onChange={props.onImportJson} className="hidden" />
        </label>
      </div>
    </div>
  );
}
