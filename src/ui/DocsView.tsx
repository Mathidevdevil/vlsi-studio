import { BookOpen, CheckCircle2, Info, ShieldAlert } from 'lucide-react';
import { useToastStore } from './toastStore';

const IMPLEMENTED_FEATURES: ReadonlyArray<{ title: string; detail: string }> = [
  {
    title: 'Core Geometry & Cell Hierarchy',
    detail:
      'Integer nanometer database units (1 DBU = 1 nm), Manhattan polygons, 0/90/180/270 rotations & X-mirroring, cycle-safe hierarchical cells, array instances, rbush spatial index, and Command/UndoStack (Ctrl+Z / Ctrl+Shift+Z).',
  },
  {
    title: 'CMOS Layout Editor & .MAG / .GDS I/O',
    detail:
      '60fps Canvas 2D renderer with viewport culling, adaptive grid, rulers, smart guides, tools (Select, Move, Rect, Polygon, Path, Label, Ruler, Stretch), boolean merge/split via polygon-clipping, IndexedDB autosave, Magic .mag R/W, and binary GDSII R/W with IBM 8-byte reals.',
  },
  {
    title: 'Web Worker DRC Engine',
    detail:
      'Editable 180nm rule deck (min width, same/cross-layer spacing, enclosure, extension, min area, exact contact/via size, forbidden overlap), live debounced mode, interactive markers & zoom.',
  },
  {
    title: 'Circuit Extraction & Parasitics',
    detail:
      'NMOS/PMOS transistor extraction from poly-over-diff, union-find net connectivity across contacts/vias, port/label net naming, sheet-R / area+fringe-C parasitics, bidirectional net highlighting, and SPICE .subckt generation.',
  },
  {
    title: 'SPICE Engine & Waveform Viewer',
    detail:
      'Pure TypeScript MNA + LU + Newton-Raphson solver in a Web Worker: .op, .dc, adaptive trapezoidal .tran, complex .ac, thermal + 1/f .noise, Level-1 & simple short-channel MOSFET, and uPlot plots with cursors, Bode dB/phase, log axes, CSV & PNG export.',
  },
  {
    title: 'Schematic Composer & LVS',
    detail:
      'SVG schematic editor with CMOS/passive/source symbols, orthogonal wire routing, junction dots, custom subcircuit symbols, ERC checks, and worker-based LVS graph matching with parallel/series device merging & cross-probing.',
  },
  {
    title: '3D Device Physics & Stack Viewer',
    detail:
      'Three.js interactive MOSFET cross-section with live cutoff/triode/saturation bias point, Id-Vds / Id-Vgs curves, MOS-C energy band & Vth calculator, PN junction depletion width/C_j, and extruded 3D stack viewer of your active layout with X-slice cut.',
  },
  {
    title: 'RTL to GDS Flow (Tier 1 & Optional Tier 2)',
    detail:
      'Browser synthesis via @yowasp/yosys WASM to INV/NAND2/NOR2/DFF, simulated-annealing row placement + legalization, 2-layer A* maze router (metal1/metal2 + via1) with DRC & .gds export, plus an optional Docker OpenLane/OpenROAD microservice template.',
  },
];

const LIMITATIONS: readonly string[] = [
  'Educational 180nm-style generic rules only — never use for foundry tape-out or signoff.',
  'DRC checks Manhattan geometry only; diagonal edges, antenna, density, and OPC/CMP rules are omitted.',
  'Built-in SPICE supports MOSFET Level-1 plus a simplified short-channel saturation velocity factor — not BSIM3/BSIM4/BSIM-CMG.',
  'RTL-to-GDS Tier 1 uses a small 4-cell library (INV, NAND2, NOR2, DFF) and a 2-metal grid router without static timing analysis or CTS.',
  'Parasitic R/C uses simple lumped estimates per net rather than 3D field-solver extraction.',
];

export function DocsView() {
  const setTutorialOpen = useToastStore((s) => s.setTutorialOpen);

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <BookOpen className="h-6 w-6 text-blue-500" />
          <div>
            <h1 className="text-lg font-bold">VLSI Studio Documentation &amp; Scope</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Complete feature inventory, keyboard shortcuts, and honest engineering limits.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setTutorialOpen(true);
          }}
          className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
        >
          Launch Guided Tutorial
        </button>
      </div>

      <section className="grid gap-4 md:grid-cols-2">
        {IMPLEMENTED_FEATURES.map((f) => (
          <div
            key={f.title}
            className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center gap-2 text-sm font-semibold">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
              <h2>{f.title}</h2>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {f.detail}
            </p>
          </div>
        ))}
      </section>

      <section className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-5">
        <div className="flex items-start gap-2.5">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
          <div>
            <h2 className="text-sm font-semibold text-amber-800 dark:text-amber-300">
              Known Limitations (No Signoff Claims)
            </h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-700 dark:text-slate-300">
              {LIMITATIONS.map((lim) => (
                <li key={lim}>{lim}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 font-semibold">
          <Info className="h-4 w-4 text-blue-500" />
          <h2>Quick Shortcuts</h2>
        </div>
        <div className="mt-2 grid gap-2 font-mono text-[11px] sm:grid-cols-3">
          <div>Ctrl+K — Command Palette</div>
          <div>Ctrl+Z / Ctrl+Y — Undo / Redo</div>
          <div>S/D/W/O/E/C/L/P/R/M — Layout Tools</div>
          <div>Z / F — Zen Mode / Fit View</div>
          <div>Delete / Esc — Remove / Cancel</div>
          <div>0-9, Q-B — Active PDK Layer Hotkeys</div>
        </div>
      </section>
    </div>
  );
}
