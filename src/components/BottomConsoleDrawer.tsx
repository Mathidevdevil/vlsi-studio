import { useRef } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, Terminal, Trash2 } from 'lucide-react';
import type { DrcViolation } from '../drc/types';
import { useLayoutStore, zoomViewportToRect } from '../layout/layoutStore';
import { useRtl2GdsStore } from '../rtl2gds/rtl2gdsStore';
import { useDesignStore } from '../store/designStore';

interface BottomConsoleDrawerProps {
  readonly drcViolations: readonly DrcViolation[];
}

export function BottomConsoleDrawer({ drcViolations }: BottomConsoleDrawerProps) {
  const open = useLayoutStore((s) => s.bottomDrawerOpen);
  const tab = useLayoutStore((s) => s.bottomDrawerTab);
  const height = useLayoutStore((s) => s.bottomDrawerHeight);
  const consoleEntries = useLayoutStore((s) => s.consoleEntries);
  const setOpen = useLayoutStore((s) => s.setBottomDrawerOpen);
  const setTab = useLayoutStore((s) => s.setBottomDrawerTab);
  const setHeight = useLayoutStore((s) => s.setBottomDrawerHeight);
  const clearLogs = useLayoutStore((s) => s.clearConsoleLogs);
  const setViewport = useLayoutStore((s) => s.setViewport);
  const setDrcMarkers = useLayoutStore((s) => s.setDrcMarkers);
  const setRightInspectorTab = useLayoutStore((s) => s.setRightInspectorTab);

  const setActiveTab = useDesignStore((s) => s.setActiveTab);
  const tech = useDesignStore((s) => s.tech);
  const rtlLogs = useRtl2GdsStore((s) => s.logs);

  const dragStartRef = useRef<{ y: number; h: number } | null>(null);

  if (!open) return null;

  const inspectViolation = (v: DrcViolation) => {
    setActiveTab('layout');
    setRightInspectorTab('drc');
    setDrcMarkers([{ rect: v.bbox, color: '#ef4444', label: v.ruleId }]);
    setViewport(zoomViewportToRect(v.bbox));
  };

  return (
    <section
      aria-label="Workstation Console Drawer"
      style={{ height: `${height}px` }}
      className="eda-panel relative flex shrink-0 flex-col border-t select-text"
    >
      <div
        role="separator"
        aria-orientation="horizontal"
        onPointerDown={(e) => {
          dragStartRef.current = { y: e.clientY, h: height };
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // ignore synthetic pointer events
          }
        }}
        onPointerMove={(e) => {
          if (!dragStartRef.current) return;
          setHeight(dragStartRef.current.h + (dragStartRef.current.y - e.clientY));
        }}
        onPointerUp={() => {
          dragStartRef.current = null;
        }}
        onPointerCancel={() => {
          dragStartRef.current = null;
        }}
        className="absolute inset-x-0 -top-0.5 z-10 h-1.5 cursor-ns-resize hover:bg-sky-400/35"
      />

      <div className="eda-surface flex h-6 shrink-0 items-center justify-between border-b px-2 text-[11px]">
        <div className="flex items-center gap-1">
          <Terminal className="mr-1 h-3 w-3 opacity-70" />
          <button
            type="button"
            onClick={() => {
              setTab('console');
            }}
            className={`rounded-[2px] border px-2 py-0.5 font-medium ${
              tab === 'console' ? 'eda-active-chip' : 'eda-muted eda-hover border-transparent'
            }`}
          >
            Console ({consoleEntries.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('drc');
            }}
            className={`rounded-[2px] border px-2 py-0.5 font-medium ${
              tab === 'drc' ? 'eda-active-chip' : 'eda-muted eda-hover border-transparent'
            }`}
          >
            DRC ({drcViolations.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('log');
            }}
            className={`rounded-[2px] border px-2 py-0.5 font-medium ${
              tab === 'log' ? 'eda-active-chip' : 'eda-muted eda-hover border-transparent'
            }`}
          >
            Flow Log ({rtlLogs.length})
          </button>
        </div>

        <div className="flex items-center gap-1">
          {tab === 'console' && (
            <button
              type="button"
              onClick={clearLogs}
              title="Clear console"
              className="eda-muted eda-hover inline-flex items-center gap-1 rounded-[2px] px-1.5 py-0.5 text-[10px]"
            >
              <Trash2 className="h-3 w-3" />
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setOpen(false);
            }}
            aria-label="Collapse drawer"
            className="eda-muted eda-hover rounded-[2px] p-0.5"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-1 font-mono text-[11px] leading-[1.35]">
        {tab === 'console' &&
          (consoleEntries.length === 0 ? (
            <div className="eda-muted py-2">No messages in console.</div>
          ) : (
            consoleEntries.map((entry) => (
              <div key={entry.id} className="flex items-baseline gap-2 py-0.5">
                <span className="eda-muted shrink-0 text-[10px] tabular-nums">[{entry.time}]</span>
                <span
                  className={`shrink-0 text-[10px] font-semibold uppercase ${
                    entry.level === 'error'
                      ? 'text-rose-400'
                      : entry.level === 'warn'
                        ? 'text-amber-400'
                        : 'text-sky-400'
                  }`}
                >
                  {entry.source}
                </span>
                <span className="min-w-0 break-words">{entry.message}</span>
              </div>
            ))
          ))}

        {tab === 'drc' &&
          (drcViolations.length === 0 ? (
            <div className="flex items-center gap-1.5 py-2 text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />0 DRC violations under active{' '}
              {tech.name} deck.
            </div>
          ) : (
            <div className="space-y-0.5">
              {drcViolations.map((v, idx) => (
                <button
                  key={`${v.ruleId}_${idx}`}
                  type="button"
                  onClick={() => {
                    inspectViolation(v);
                  }}
                  className="eda-hover flex w-full items-center justify-between gap-2 rounded-[2px] px-1.5 py-0.5 text-left"
                >
                  <span className="flex min-w-0 items-center gap-1.5 truncate">
                    <AlertTriangle className="h-3 w-3 shrink-0 text-rose-400" />
                    <span className="text-rose-400">[{v.ruleId}]</span>
                    <span className="truncate">{v.message}</span>
                  </span>
                  <span className="eda-muted shrink-0 text-[10px] tabular-nums">
                    ({(v.bbox.x1 / tech.lambdaNm).toFixed(1)}λ,{' '}
                    {(v.bbox.y1 / tech.lambdaNm).toFixed(1)}λ)
                  </span>
                </button>
              ))}
            </div>
          ))}

        {tab === 'log' &&
          (rtlLogs.length === 0 ? (
            <div className="eda-muted py-2">
              No RTL-to-GDS flow log yet. Run RTL → GDS to stream synthesis/P&amp;R logs here.
            </div>
          ) : (
            rtlLogs.map((line, i) => (
              <div key={i} className="flex gap-2 py-0.5">
                <span className="eda-muted w-7 shrink-0 text-right text-[10px] tabular-nums">
                  {String(i + 1).padStart(3, '0')}
                </span>
                <span className="min-w-0 break-all">{line}</span>
              </div>
            ))
          ))}
      </div>
    </section>
  );
}
