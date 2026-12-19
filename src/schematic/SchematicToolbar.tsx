import {
  ChevronRight,
  Copy,
  Download,
  FilePlus2,
  FlipVertical,
  FolderOpen,
  Map as MapIcon,
  Maximize2,
  MousePointer,
  PlusSquare,
  Redo2,
  RotateCw,
  ScanSearch,
  Search,
  Spline,
  Tag,
  Undo2,
  X,
} from 'lucide-react';
import type { RefObject } from 'react';
import type { SchematicTool } from './schematicStore';
import type { SchematicProject } from './types';

interface SchematicToolbarProps {
  readonly project: SchematicProject;
  readonly activeTool: SchematicTool;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly minimapOpen: boolean;
  readonly searchQuery: string;
  readonly searchCount: number;
  readonly searchIndex: number;
  readonly searchInputRef: RefObject<HTMLInputElement>;
  readonly onSetTool: (tool: SchematicTool) => void;
  readonly onClearWire: () => void;
  readonly onToggleMinimap: () => void;
  readonly onSearchChange: (q: string) => void;
  readonly onSearchStep: (delta: 1 | -1) => void;
  readonly onClearSearch: () => void;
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
    <div className="eda-surface flex flex-wrap items-center justify-between gap-2 border-b px-2.5 py-1 text-xs">
      <div className="flex flex-wrap items-center gap-1">
        <div className="eda-input flex items-center gap-0.5 rounded-[2px] border p-0.5">
          <button
            type="button"
            onClick={() => {
              props.onSetTool('select');
            }}
            className={`inline-flex h-6 items-center gap-1 rounded-[2px] border border-transparent px-2 text-[11px] font-medium ${
              props.activeTool === 'select'
                ? 'eda-active-chip'
                : 'eda-muted eda-hover hover:text-[var(--vlsi-text)]'
            }`}
          >
            <MousePointer className="h-3.5 w-3.5" /> Select
          </button>
          <button
            type="button"
            onClick={() => {
              props.onSetTool('wire');
              props.onClearWire();
            }}
            className={`inline-flex h-6 items-center gap-1 rounded-[2px] border border-transparent px-2 text-[11px] font-medium ${
              props.activeTool === 'wire'
                ? 'eda-active-chip'
                : 'eda-muted eda-hover hover:text-[var(--vlsi-text)]'
            }`}
          >
            <Spline className="h-3.5 w-3.5" /> Wire
          </button>
          <button
            type="button"
            onClick={() => {
              props.onSetTool('label');
            }}
            className={`inline-flex h-6 items-center gap-1 rounded-[2px] border border-transparent px-2 text-[11px] font-medium ${
              props.activeTool === 'label'
                ? 'eda-active-chip'
                : 'eda-muted eda-hover hover:text-[var(--vlsi-text)]'
            }`}
          >
            <Tag className="h-3.5 w-3.5" /> Label
          </button>
          <button
            type="button"
            onClick={() => {
              props.onSetTool('zoombox');
            }}
            title="Zoom to Box (Z)"
            className={`inline-flex h-6 items-center gap-1 rounded-[2px] border border-transparent px-2 text-[11px] font-medium ${
              props.activeTool === 'zoombox'
                ? 'eda-active-chip'
                : 'eda-muted eda-hover hover:text-[var(--vlsi-text)]'
            }`}
          >
            <ScanSearch className="h-3.5 w-3.5" /> Zoom Box
          </button>
        </div>

        <div className="mx-0.5 h-4 w-px bg-[var(--vlsi-border)]" />

        <div className="eda-input flex items-center gap-0.5 rounded-[2px] border p-0.5">
          <button
            type="button"
            onClick={props.onRotate}
            title="Rotate 90° (R)"
            className="eda-hover inline-flex h-6 w-6 items-center justify-center rounded-[2px]"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={props.onMirror}
            title="Mirror"
            className="eda-hover inline-flex h-6 w-6 items-center justify-center rounded-[2px]"
          >
            <FlipVertical className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={props.onCopy}
            title="Duplicate"
            className="eda-hover inline-flex h-6 w-6 items-center justify-center rounded-[2px]"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="eda-input flex items-center gap-0.5 rounded-[2px] border p-0.5">
          <button
            type="button"
            disabled={!props.canUndo}
            onClick={props.onUndo}
            title="Undo (Ctrl+Z)"
            className="eda-hover inline-flex h-6 w-6 items-center justify-center rounded-[2px] disabled:opacity-30"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!props.canRedo}
            onClick={props.onRedo}
            title="Redo (Ctrl+Y)"
            className="eda-hover inline-flex h-6 w-6 items-center justify-center rounded-[2px] disabled:opacity-30"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={props.onFitView}
          title="Fit schematic to view (F)"
          className="eda-input eda-hover inline-flex h-[26px] items-center gap-1 rounded-[2px] border px-2 text-[11px] font-medium"
        >
          <Maximize2 className="h-3 w-3" /> Fit
        </button>

        <button
          type="button"
          onClick={props.onToggleMinimap}
          title="Toggle Minimap Overview"
          className={`inline-flex h-[26px] items-center gap-1 rounded-[2px] border px-2 text-[11px] font-medium ${
            props.minimapOpen ? 'eda-active-chip' : 'eda-input eda-hover'
          }`}
        >
          <MapIcon className="h-3 w-3" /> Map
        </button>

        <div className="eda-input flex h-[26px] items-center gap-1 rounded-[2px] border px-1.5">
          <Search className="eda-muted h-3 w-3 shrink-0" />
          <input
            ref={props.searchInputRef}
            type="text"
            aria-label="Find instance or net"
            placeholder="Find inst/net (Ctrl+F)"
            value={props.searchQuery}
            onChange={(e) => {
              props.onSearchChange(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                props.onSearchStep(e.shiftKey ? -1 : 1);
              } else if (e.key === 'Escape') {
                props.onClearSearch();
                e.currentTarget.blur();
              }
            }}
            className="w-32 bg-transparent font-mono text-[11px] focus:outline-none"
          />
          {props.searchQuery && (
            <>
              <span className="eda-muted font-mono text-[10px] tabular-nums">
                {props.searchCount > 0 ? `${props.searchIndex + 1}/${props.searchCount}` : '0/0'}
              </span>
              {props.searchCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    props.onSearchStep(1);
                  }}
                  title="Next match (Enter)"
                  className="eda-hover rounded-[2px] p-0.5"
                >
                  <ChevronRight className="h-3 w-3" />
                </button>
              )}
              <button
                type="button"
                onClick={props.onClearSearch}
                title="Clear search"
                className="eda-hover rounded-[2px] p-0.5"
              >
                <X className="h-3 w-3" />
              </button>
            </>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1">
        <select
          value={props.project.activeSheetName}
          onChange={(e) => {
            props.onSelectSheet(e.target.value);
          }}
          aria-label="Active schematic sheet"
          className="eda-input h-[26px] rounded-[2px] border px-2 font-mono text-[11px] focus:outline-none"
        >
          {Object.keys(props.project.sheets).map((nm) => (
            <option key={nm} value={nm} className="bg-[var(--vlsi-surface)]">
              {nm}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={props.onNewSheet}
          title="New Sheet"
          className="eda-input eda-hover inline-flex h-[26px] w-[26px] items-center justify-center rounded-[2px] border"
        >
          <FilePlus2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={props.onCreateSymbol}
          title="Create Subcircuit Symbol"
          className="eda-input eda-hover inline-flex h-[26px] items-center gap-1 rounded-[2px] border px-2 text-[11px]"
        >
          <PlusSquare className="h-3.5 w-3.5" /> Symbol
        </button>
        <button
          type="button"
          onClick={props.onExportJson}
          className="eda-input eda-hover inline-flex h-[26px] items-center gap-1 rounded-[2px] border px-2 text-[11px]"
        >
          <Download className="h-3.5 w-3.5" /> JSON
        </button>
        <label className="eda-input eda-hover inline-flex h-[26px] cursor-pointer items-center gap-1 rounded-[2px] border px-2 text-[11px]">
          <FolderOpen className="h-3.5 w-3.5" /> Open
          <input type="file" accept=".json" onChange={props.onImportJson} className="hidden" />
        </label>
      </div>
    </div>
  );
}
