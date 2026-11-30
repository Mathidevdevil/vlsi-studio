import { useEffect, useMemo, useRef, useState } from 'react';
import { Command, Search, X } from 'lucide-react';
import { exportLibraryToGdsii } from '../io/gdsii';
import { serializeUnifiedProject } from '../io/project';
import { useLayoutStore } from '../layout/layoutStore';
import { useSchematicStore } from '../schematic/schematicStore';
import { useDesignStore } from '../store/designStore';
import { useToastStore } from './toastStore';

interface PaletteAction {
  readonly id: string;
  readonly category: string;
  readonly label: string;
  readonly shortcut?: string;
  readonly run: () => void;
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const library = useDesignStore((s) => s.library);
  const tech = useDesignStore((s) => s.tech);
  const coordUnit = useDesignStore((s) => s.coordUnit);
  const simulatorNetlist = useDesignStore((s) => s.simulatorNetlist);
  const setActiveTab = useDesignStore((s) => s.setActiveTab);
  const setActiveCell = useDesignStore((s) => s.setActiveCell);
  const toggleTheme = useDesignStore((s) => s.toggleTheme);
  const setCoordUnit = useDesignStore((s) => s.setCoordUnit);
  const undo = useDesignStore((s) => s.undo);
  const redo = useDesignStore((s) => s.redo);

  const setTool = useLayoutStore((s) => s.setTool);
  const setRightInspectorTab = useLayoutStore((s) => s.setRightInspectorTab);
  const setShowShortcutsModal = useLayoutStore((s) => s.setShowShortcutsModal);
  const schematicProject = useSchematicStore((s) => s.project);
  const pushToast = useToastStore((s) => s.pushToast);
  const setTutorialOpen = useToastStore((s) => s.setTutorialOpen);

  useEffect(() => {
    if (open) {
      setQuery('');
      setCursor(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const actions = useMemo<PaletteAction[]>(() => {
    const base: PaletteAction[] = [
      ...(
        [
          ['layout', 'Switch to Layout Editor'],
          ['schematic', 'Switch to Schematic Composer'],
          ['simulate', 'Switch to SPICE Simulator'],
          ['physics', 'Switch to Device Physics 3D'],
          ['rtl2gds', 'Switch to RTL to GDS Flow'],
          ['docs', 'Open Documentation & Limitations'],
          ['about', 'Open About VLSI Studio'],
        ] as const
      ).map(([tabId, label]) => ({
        id: `tab-${tabId}`,
        category: 'View',
        label,
        run: () => {
          setActiveTab(tabId);
        },
      })),
      {
        id: 'act-tutorial',
        category: 'Action',
        label: 'Start Guided Tutorial (INV -> DRC -> Extract -> Sim)',
        run: () => {
          setActiveTab('layout');
          setTutorialOpen(true);
        },
      },
      {
        id: 'act-drc',
        category: 'Action',
        label: 'Open DRC Panel',
        run: () => {
          setActiveTab('layout');
          setRightInspectorTab('drc');
        },
      },
      {
        id: 'act-extract',
        category: 'Action',
        label: 'Open Extraction Panel',
        run: () => {
          setActiveTab('layout');
          setRightInspectorTab('extract');
        },
      },
      {
        id: 'act-gds',
        category: 'Export',
        label: 'Export Library to GDSII (.gds)',
        run: () => {
          const bytes = exportLibraryToGdsii(library, tech);
          const copy = new Uint8Array(bytes.byteLength);
          copy.set(bytes);
          const url = URL.createObjectURL(
            new Blob([copy.buffer], { type: 'application/octet-stream' }),
          );
          const a = document.createElement('a');
          a.href = url;
          a.download = `${library.name}.gds`;
          a.click();
          URL.revokeObjectURL(url);
          pushToast(`Exported ${library.name}.gds`, 'success');
        },
      },
      {
        id: 'act-proj',
        category: 'Export',
        label: 'Export Unified Project (.vlsiproj.json)',
        run: () => {
          const json = serializeUnifiedProject({
            library,
            schematic: schematicProject,
            simulatorNetlist,
          });
          const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
          const a = document.createElement('a');
          a.href = url;
          a.download = `${library.name}.vlsiproj.json`;
          a.click();
          URL.revokeObjectURL(url);
          pushToast(`Saved ${library.name}.vlsiproj.json`, 'success');
        },
      },
      {
        id: 'tool-select',
        category: 'Layout Tool',
        label: 'Tool: Select',
        shortcut: 'V',
        run: () => {
          setActiveTab('layout');
          setTool('select');
        },
      },
      {
        id: 'tool-rect',
        category: 'Layout Tool',
        label: 'Tool: Rectangle',
        shortcut: 'R',
        run: () => {
          setActiveTab('layout');
          setTool('rect');
        },
      },
      {
        id: 'tool-poly',
        category: 'Layout Tool',
        label: 'Tool: Polygon',
        shortcut: 'P',
        run: () => {
          setActiveTab('layout');
          setTool('polygon');
        },
      },
      {
        id: 'tool-path',
        category: 'Layout Tool',
        label: 'Tool: Path Wire',
        shortcut: 'W',
        run: () => {
          setActiveTab('layout');
          setTool('path');
        },
      },
      {
        id: 'tool-label',
        category: 'Layout Tool',
        label: 'Tool: Label / Port',
        shortcut: 'L',
        run: () => {
          setActiveTab('layout');
          setTool('label');
        },
      },
      {
        id: 'tool-ruler',
        category: 'Layout Tool',
        label: 'Tool: Ruler',
        shortcut: 'K',
        run: () => {
          setActiveTab('layout');
          setTool('ruler');
        },
      },
      { id: 'act-undo', category: 'Edit', label: 'Undo', shortcut: 'Ctrl+Z', run: undo },
      { id: 'act-redo', category: 'Edit', label: 'Redo', shortcut: 'Ctrl+Shift+Z', run: redo },
      { id: 'act-theme', category: 'Prefs', label: 'Toggle Light / Dark Theme', run: toggleTheme },
      {
        id: 'act-units',
        category: 'Prefs',
        label: 'Toggle Display Units (µm / λ)',
        run: () => {
          setCoordUnit(coordUnit === 'um' ? 'lambda' : 'um');
        },
      },
      {
        id: 'act-keys',
        category: 'Help',
        label: 'Show Keyboard Shortcuts',
        shortcut: '?',
        run: () => {
          setActiveTab('layout');
          setShowShortcutsModal(true);
        },
      },
    ];
    for (const cellName of Object.keys(library.cells)) {
      base.push({
        id: `cell-${cellName}`,
        category: 'Cell',
        label: `Edit Cell: ${cellName}`,
        run: () => {
          setActiveTab('layout');
          setActiveCell(cellName);
        },
      });
    }
    return base;
  }, [
    coordUnit,
    library,
    pushToast,
    redo,
    schematicProject,
    setActiveCell,
    setActiveTab,
    setCoordUnit,
    setRightInspectorTab,
    setShowShortcutsModal,
    setTool,
    setTutorialOpen,
    simulatorNetlist,
    tech,
    toggleTheme,
    undo,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) => a.label.toLowerCase().includes(q) || a.category.toLowerCase().includes(q),
    );
  }, [actions, query]);

  if (!open) return null;

  const execSelected = (idx: number) => {
    const act = filtered[idx];
    if (!act) return;
    act.run();
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-20 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-xl border border-slate-700 bg-white shadow-2xl dark:bg-slate-900"
        onClick={(e) => {
          e.stopPropagation();
        }}
      >
        <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2.5 dark:border-slate-800">
          <Search className="h-4 w-4 text-slate-400" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setCursor(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setCursor((c) => Math.min(filtered.length - 1, c + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setCursor((c) => Math.max(0, c - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                execSelected(cursor);
              }
            }}
            placeholder="Search views, tools, cells, or actions..."
            className="flex-1 bg-transparent text-xs outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="rounded p-1 text-slate-400 hover:bg-slate-800"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <ul className="max-h-72 overflow-y-auto py-1 text-xs" role="listbox">
          {filtered.length === 0 && (
            <li className="px-4 py-6 text-center text-slate-400">No matching commands</li>
          )}
          {filtered.map((item, idx) => (
            <li key={item.id}>
              <button
                type="button"
                role="option"
                aria-selected={idx === cursor}
                onMouseEnter={() => {
                  setCursor(idx);
                }}
                onClick={() => {
                  execSelected(idx);
                }}
                className={`flex w-full items-center justify-between px-3 py-2 text-left ${
                  idx === cursor
                    ? 'bg-blue-600 text-white'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span className="flex items-center gap-2">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                      idx === cursor
                        ? 'bg-blue-700 text-blue-100'
                        : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {item.category}
                  </span>
                  <span>{item.label}</span>
                </span>
                {item.shortcut && (
                  <kbd className="rounded border border-current/25 px-1.5 py-0.5 font-mono text-[10px] opacity-80">
                    {item.shortcut}
                  </kbd>
                )}
              </button>
            </li>
          ))}
        </ul>

        <div className="flex items-center justify-between border-t border-slate-200 px-3 py-1.5 text-[10px] text-slate-400 dark:border-slate-800">
          <span className="inline-flex items-center gap-1">
            <Command className="h-3 w-3" /> Ctrl+K to open anywhere
          </span>
          <span>↑↓ navigate · Enter run · Esc close</span>
        </div>
      </div>
    </div>
  );
}
