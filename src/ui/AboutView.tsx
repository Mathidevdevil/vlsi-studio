import { Cpu, GraduationCap, Layers, ShieldAlert } from 'lucide-react';
import { useDesignStore } from '../store/designStore';
import { useToastStore } from './toastStore';

export function AboutView() {
  const tech = useDesignStore((s) => s.tech);
  const setActiveTab = useDesignStore((s) => s.setActiveTab);
  const setTutorialOpen = useToastStore((s) => s.setTutorialOpen);

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Cpu className="h-6 w-6 text-blue-500" />
            <h1 className="text-xl font-bold">VLSI Studio</h1>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setTutorialOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-500"
            >
              <GraduationCap className="h-3.5 w-3.5" />
              Start Tutorial
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('docs');
              }}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              Read Docs
            </button>
          </div>
        </div>
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
          Free, browser-based educational IC design environment requiring no login and no install.
          Explore full-custom CMOS layout, DRC, parasitic extraction, schematic composer, LVS, SPICE
          simulation, 3D device physics, RTL-to-GDS, and GDSII binary export directly in your
          browser.
        </p>
      </section>

      <section className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-6">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
          <div>
            <h2 className="text-base font-semibold text-amber-800 dark:text-amber-300">
              Educational Scope &amp; Limitations
            </h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700 dark:text-slate-300">
              <li>
                <strong>Not a signoff tool:</strong> VLSI Studio uses a generic 180nm-style CMOS
                process ({tech.processName}), not a certified foundry PDK or commercial signoff
                suite.
              </li>
              <li>
                <strong>Simplified models:</strong> Design rules, parasitic coefficients, Level-1 /
                short-channel SPICE equations, and Tier 1 RTL-to-GDS routing omit foundry OPC/CMP,
                antenna rules, static timing signoff, and BSIM4 models.
              </li>
              <li>
                <strong>Integer DBU coordinates:</strong> Internally 1 DBU = 1 nm (grid{' '}
                {tech.gridDbu} nm, λ = {tech.lambdaNm} nm); UI coordinates render in µm or λ.
              </li>
            </ul>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2 font-semibold">
          <Layers className="h-4 w-4 text-emerald-500" />
          <h2>All Phases Active (1–9)</h2>
        </div>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          Layout Editor (.json / .mag / .gds / .cir), Worker DRC with Auto-Fix, Extractor &amp; LVS,
          PCell Generator, Multi-PDK Decks (sky130A, gf180mcuD, SG13G2, FreePDK45, SCMOS), Schematic
          Composer, SPICE Waveforms, Three.js 3D Silicon Stack, and 5-Step RTL-to-GDS with OpenLane
          integration are ready.
        </p>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-semibold">Acknowledgments</h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
          Desktop-EDA workspace workflows, multi-PDK layer stacks, and starter template categories
          were inspired by <strong>EEENHUB Open Web Labs (eeenhub.com/vlsi)</strong>, built from
          scratch in original TypeScript as an educational workbench.
        </p>
      </section>
    </div>
  );
}
