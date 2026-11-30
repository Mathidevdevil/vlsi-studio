import { X } from 'lucide-react';

interface PhysicsHelpModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

export function PhysicsHelpModal({ open, onClose }: PhysicsHelpModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-700 bg-slate-900 p-5 text-xs text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <h2 className="text-sm font-semibold">Semiconductor Physics Equations Reference</h2>
          <button type="button" onClick={onClose} aria-label="Close equations help">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <section className="rounded-lg border border-slate-800 p-3">
            <h3 className="font-semibold text-blue-400">
              1. MOSFET Level-1 (+ Body Effect &amp; CLM)
            </h3>
            <p className="mt-1 font-mono text-slate-300">Vth = Vto + γ · (√(φ + Vsb) − √φ)</p>
            <p className="mt-1 font-mono text-slate-300">
              Triode (Vds &lt; Vgs − Vth): Id = μ·Cox·(W/L)·[(Vgs−Vth)Vds − ½Vds²]·(1 + λVds)
            </p>
            <p className="mt-1 font-mono text-slate-300">
              Saturation (Vds ≥ Vgs − Vth): Id = ½·μ·Cox·(W/L)·(Vgs−Vth)²·(1 + λVds)
            </p>
            <p className="mt-1 text-slate-400">
              With short-channel velocity saturation enabled, Id is scaled by 1 / (1 + Vds_eff /
              (Esat·L)).
            </p>
          </section>

          <section className="rounded-lg border border-slate-800 p-3">
            <h3 className="font-semibold text-emerald-400">
              2. MOS-Capacitor Threshold &amp; Regimes
            </h3>
            <p className="mt-1 font-mono text-slate-300">φF = Vt · ln(Na / ni), Cox = εox / tox</p>
            <p className="mt-1 font-mono text-slate-300">
              Vth = Vfb + 2φF + √(2·εSi·q·Na·2φF) / Cox
            </p>
            <p className="mt-1 text-slate-400">
              Accumulation when Vg ≤ Vfb, Depletion for Vfb &lt; Vg &lt; Vth, Strong Inversion when
              Vg ≥ Vth.
            </p>
          </section>

          <section className="rounded-lg border border-slate-800 p-3">
            <h3 className="font-semibold text-amber-400">
              3. Step PN-Junction Depletion &amp; Capacitance
            </h3>
            <p className="mt-1 font-mono text-slate-300">Vbi = Vt · ln(Na · Nd / ni²)</p>
            <p className="mt-1 font-mono text-slate-300">
              Wd = √[ (2·εSi·(Vbi + Vr)/q) · (1/Na + 1/Nd) ], Cj = εSi · Area / Wd
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
