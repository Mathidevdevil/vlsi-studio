import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, GraduationCap, X } from 'lucide-react';
import { useLayoutStore } from '../layout/layoutStore';
import { useDesignStore } from '../store/designStore';
import { useToastStore } from './toastStore';

interface TourStep {
  readonly title: string;
  readonly body: string;
  readonly selector: string;
  readonly prepare: () => void;
}

export function GuidedTutorial() {
  const open = useToastStore((s) => s.tutorialOpen);
  const setTutorialOpen = useToastStore((s) => s.setTutorialOpen);
  const setActiveTab = useDesignStore((s) => s.setActiveTab);
  const setActiveCell = useDesignStore((s) => s.setActiveCell);
  const setTool = useLayoutStore((s) => s.setTool);
  const setRightTab = useLayoutStore((s) => s.setRightInspectorTab);

  const [stepIdx, setStepIdx] = useState(0);
  const [highlightRect, setHighlightRect] = useState<DOMRect | null>(null);

  const steps: readonly TourStep[] = [
    {
      title: '1. Draw / Inspect an Inverter',
      body: 'Use the Rectangle tool (R) on nwell, pwell, ndiff, pdiff, poly, contact, and metal1 — or inspect the pre-built INV cell here on the canvas.',
      selector: '[data-tour="tool-rect"]',
      prepare: () => {
        setActiveTab('layout');
        setActiveCell('INV');
        setTool('rect');
      },
    },
    {
      title: '2. Run Design Rule Check (DRC)',
      body: 'Open the DRC tab on the right inspector and click "Run DRC" to verify min width, spacing, enclosure, and extension rules.',
      selector: '[data-tour="run-drc-btn"]',
      prepare: () => {
        setActiveTab('layout');
        setRightTab('drc');
      },
    },
    {
      title: '3. Extract Netlist & Parasitics',
      body: 'Switch to the Extract tab and click "Extract" to recognize NMOS/PMOS transistors, trace metal/contact connectivity, and estimate R/C.',
      selector: '[data-tour="run-extract-btn"]',
      prepare: () => {
        setActiveTab('layout');
        setRightTab('extract');
      },
    },
    {
      title: '4. Simulate Transient Waveforms',
      body: 'Click "Sim" after extracting (or jump to the Simulate tab) and click Run to plot V(in) and V(out) on the uPlot waveform viewer.',
      selector: '[data-tour="nav-simulate"]',
      prepare: () => {
        setActiveTab('simulate');
      },
    },
    {
      title: '5. Export Standard GDSII (.gds)',
      body: 'Back in Layout (or RTL to GDS), click ".GDS" to stream out a binary GDSII file ready for external viewers like KLayout or Magic.',
      selector: '[data-tour="export-gds"]',
      prepare: () => {
        setActiveTab('layout');
        setRightTab('props');
      },
    },
  ];

  useEffect(() => {
    if (!open) return;
    const step = steps[stepIdx];
    step?.prepare();
    const timer = window.setTimeout(() => {
      const target = step ? document.querySelector(step.selector) : null;
      setHighlightRect(target ? target.getBoundingClientRect() : null);
    }, 80);
    return () => {
      window.clearTimeout(timer);
    };
  }, [open, stepIdx]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null;
  const current = steps[stepIdx];
  if (!current) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-50">
      {highlightRect && (
        <div
          aria-hidden="true"
          className="fixed rounded-lg ring-4 ring-amber-400 transition-all duration-200"
          style={{
            left: Math.max(4, highlightRect.left - 4),
            top: Math.max(4, highlightRect.top - 4),
            width: highlightRect.width + 8,
            height: highlightRect.height + 8,
            boxShadow: '0 0 0 9999px rgba(2, 6, 23, 0.55)',
          }}
        />
      )}

      <div
        role="dialog"
        aria-label="Guided Tutorial"
        className="pointer-events-auto fixed bottom-5 left-1/2 w-[min(92vw,420px)] -translate-x-1/2 rounded-xl border border-slate-700 bg-slate-900 p-4 text-xs text-slate-100 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold text-amber-300">
            <GraduationCap className="h-4 w-4" />
            <span>{current.title}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setTutorialOpen(false);
            }}
            aria-label="Close tutorial"
            className="rounded p-1 text-slate-400 hover:bg-slate-800"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <p className="mt-2 leading-relaxed text-slate-300">{current.body}</p>

        <div className="mt-4 flex items-center justify-between">
          <span className="font-mono text-[11px] text-slate-400">
            Step {stepIdx + 1} / {steps.length}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={stepIdx === 0}
              onClick={() => {
                setStepIdx((i) => Math.max(0, i - 1));
              }}
              className="inline-flex items-center gap-1 rounded border border-slate-700 px-2.5 py-1 hover:bg-slate-800 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Back
            </button>
            {stepIdx < steps.length - 1 ? (
              <button
                type="button"
                onClick={() => {
                  setStepIdx((i) => Math.min(steps.length - 1, i + 1));
                }}
                className="inline-flex items-center gap-1 rounded bg-blue-600 px-3 py-1 font-medium text-white hover:bg-blue-500"
              >
                Next <ChevronRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setStepIdx(0);
                  setTutorialOpen(false);
                }}
                className="rounded bg-emerald-600 px-3 py-1 font-medium text-white hover:bg-emerald-500"
              >
                Finish
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
