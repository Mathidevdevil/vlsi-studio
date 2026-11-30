import { DrcPanel } from '../drc';
import { ExtractPanel } from '../extract';
import { PropertiesPanel } from './PropertiesPanel';
import { useLayoutStore } from './layoutStore';

export function RightInspectorTabs() {
  const tab = useLayoutStore((s) => s.rightInspectorTab);
  const setTab = useLayoutStore((s) => s.setRightInspectorTab);

  return (
    <aside
      aria-label="Inspector panel"
      className="flex h-full flex-col border-l border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
    >
      <div
        role="tablist"
        aria-label="Inspector sections"
        className="grid grid-cols-3 border-b border-slate-200 text-xs font-medium dark:border-slate-800"
      >
        {(
          [
            ['props', 'Props'],
            ['drc', 'DRC'],
            ['extract', 'Extract'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            data-tour={`tab-${id}`}
            onClick={() => {
              setTab(id);
            }}
            className={`py-2 transition ${
              tab === id
                ? 'border-b-2 border-blue-500 text-blue-600 dark:text-blue-400'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === 'props' && <PropertiesPanel />}
        {tab === 'drc' && <DrcPanel />}
        {tab === 'extract' && <ExtractPanel />}
      </div>
    </aside>
  );
}
