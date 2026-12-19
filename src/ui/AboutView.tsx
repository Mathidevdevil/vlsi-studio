import { Cpu, GraduationCap, Layers, ShieldAlert } from 'lucide-react';
import { useDesignStore } from '../store/designStore';
import { useToastStore } from './toastStore';

export function AboutView() {
  const tech = useDesignStore((s) => s.tech);
  const setActiveTab = useDesignStore((s) => s.setActiveTab);
  const setTutorialOpen = useToastStore((s) => s.setTutorialOpen);

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 sm:p-6">
      <section className="eda-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="eda-active-chip flex h-9 w-9 items-center justify-center rounded-xl border">
              <Cpu className="h-5 w-5" />
            </div>
            <h1 className="text-xl font-bold tracking-tight">VLSI Studio</h1>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setTutorialOpen(true);
              }}
              className="eda-active-chip inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition hover:brightness-110"
            >
              <GraduationCap className="h-3.5 w-3.5" />
              Start Tutorial
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('docs');
              }}
              className="eda-input eda-hover rounded-xl border px-3.5 py-1.5 text-xs font-medium transition"
            >
              Read Docs
            </button>
          </div>
        </div>
        <p className="eda-muted mt-3 text-[13px] leading-relaxed">
          Free, browser-based educational IC design environment requiring no login and no install.
          Explore full-custom CMOS layout, DRC, parasitic extraction, schematic composer, LVS, SPICE
          simulation, 3D device physics, RTL-to-GDS, and GDSII binary export directly in your
          browser.
        </p>
      </section>

      <section className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-5">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
          <div>
            <h2 className="text-sm font-semibold text-amber-400">
              Educational Scope &amp; Limitations
            </h2>
            <ul className="eda-muted mt-2 list-disc space-y-1 pl-5 text-xs leading-relaxed">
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

      <section className="eda-card p-5">
        <div className="flex items-center gap-2 font-semibold">
          <Layers className="h-4 w-4 text-emerald-400" />
          <h2>All Phases Active (1–9)</h2>
        </div>
        <p className="eda-muted mt-2 text-xs leading-relaxed">
          Layout Editor (.json / .mag / .gds / .cir), Worker DRC with Auto-Fix, Extractor &amp; LVS,
          PCell Generator, Multi-PDK Decks (sky130A, gf180mcuD, SG13G2, FreePDK45, SCMOS), Schematic
          Composer, SPICE Waveforms, Three.js 3D Silicon Stack, and 5-Step RTL-to-GDS with OpenLane
          integration are ready.
        </p>
      </section>

      <section className="eda-card p-5">
        <h2 className="font-semibold">Acknowledgments</h2>
        <p className="eda-muted mt-2 text-xs leading-relaxed">
          Desktop-EDA workspace workflows, multi-PDK layer stacks, and starter template categories
          were inspired by <strong>EEENHUB Open Web Labs (eeenhub.com/vlsi)</strong>, built from
          scratch in original TypeScript as an educational workbench.
        </p>
      </section>
    </div>
  );
}
