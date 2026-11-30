import { useMemo, useState } from 'react';
import { computeMosCapacitor, computePnJunction } from './equations';

export function BandAndPnView() {
  const [naExp, setNaExp] = useState(17);
  const [toxNm, setToxNm] = useState(4.1);
  const [vgV, setVgV] = useState(1.2);

  const [pnNaExp, setPnNaExp] = useState(17);
  const [pnNdExp, setPnNdExp] = useState(18);
  const [vRev, setVRev] = useState(1.8);
  const [areaUm2, setAreaUm2] = useState(10);

  const mosCap = useMemo(
    () => computeMosCapacitor(Math.pow(10, naExp), toxNm, vgV),
    [naExp, toxNm, vgV],
  );

  const pn = useMemo(
    () => computePnJunction(Math.pow(10, pnNaExp), Math.pow(10, pnNdExp), vRev, areaUm2),
    [areaUm2, pnNaExp, pnNdExp, vRev],
  );

  // Band coordinates across oxide (x=60..120) and Si (x=120..360)
  const bendPx = Math.max(-40, Math.min(55, mosCap.psiS * 48));
  const ecBulkY = 80;
  const evBulkY = 150;
  const eiBulkY = 115;
  const efBulkY = eiBulkY + mosCap.phiF * 30;
  const efMetalY = efBulkY + vgV * 24;

  const siPoints = (yBulk: number) =>
    Array.from({ length: 17 }, (_, i) => {
      const frac = 1 - i / 16;
      const x = 120 + i * 15;
      const y = yBulk + bendPx * frac * frac;
      return `${x},${y.toFixed(1)}`;
    }).join(' ');

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {/* MOS-Capacitor Band Diagram */}
      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">MOS-Capacitor Energy Bands</h3>
          <span
            className={`rounded-full px-2.5 py-0.5 font-semibold uppercase ${
              mosCap.regime === 'inversion'
                ? 'bg-emerald-500/20 text-emerald-400'
                : mosCap.regime === 'depletion'
                  ? 'bg-amber-500/20 text-amber-400'
                  : 'bg-sky-500/20 text-sky-400'
            }`}
          >
            {mosCap.regime}
          </span>
        </div>

        <svg viewBox="0 0 400 210" className="w-full rounded-lg bg-slate-950 p-2">
          {/* Gate & Oxide */}
          <rect x={20} y={30} width={40} height={150} fill="#334155" />
          <rect x={60} y={30} width={60} height={150} fill="#0c4a6e" fillOpacity={0.55} />
          <text x={40} y={22} textAnchor="middle" fill="#94a3b8" fontSize={10}>
            Gate
          </text>
          <text x={90} y={22} textAnchor="middle" fill="#38bdf8" fontSize={10}>
            SiO₂
          </text>
          <text x={240} y={22} textAnchor="middle" fill="#cbd5e1" fontSize={10}>
            p-Si Substrate
          </text>

          {/* Oxide barrier lines */}
          <line x1={60} y1={42} x2={120} y2={42 + bendPx * 0.4} stroke="#38bdf8" strokeWidth={2} />
          <line
            x1={60}
            y1={172}
            x2={120}
            y2={172 + bendPx * 0.4}
            stroke="#38bdf8"
            strokeWidth={2}
          />

          {/* Metal Ef */}
          <line
            x1={20}
            y1={efMetalY}
            x2={60}
            y2={efMetalY}
            stroke="#f472b6"
            strokeDasharray="4 3"
            strokeWidth={2}
          />

          {/* Semiconductor Ec, Ei, Ef, Ev */}
          <polyline points={siPoints(ecBulkY)} fill="none" stroke="#f87171" strokeWidth={2} />
          <polyline
            points={siPoints(eiBulkY)}
            fill="none"
            stroke="#94a3b8"
            strokeDasharray="3 3"
            strokeWidth={1.5}
          />
          <line
            x1={120}
            y1={efBulkY}
            x2={360}
            y2={efBulkY}
            stroke="#f472b6"
            strokeDasharray="4 3"
            strokeWidth={2}
          />
          <polyline points={siPoints(evBulkY)} fill="none" stroke="#60a5fa" strokeWidth={2} />

          <text x={365} y={ecBulkY + 3} fill="#f87171" fontSize={10}>
            Ec
          </text>
          <text x={365} y={eiBulkY + 3} fill="#94a3b8" fontSize={10}>
            Ei
          </text>
          <text x={365} y={efBulkY + 3} fill="#f472b6" fontSize={10}>
            Ef
          </text>
          <text x={365} y={evBulkY + 3} fill="#60a5fa" fontSize={10}>
            Ev
          </text>
        </svg>

        <div className="grid grid-cols-3 gap-2">
          <label>
            Vg = {vgV.toFixed(2)} V
            <input
              type="range"
              min={-1.8}
              max={2.0}
              step={0.05}
              value={vgV}
              onChange={(e) => {
                setVgV(Number(e.target.value));
              }}
              className="w-full"
            />
          </label>
          <label>
            tox = {toxNm.toFixed(1)} nm
            <input
              type="range"
              min={2.0}
              max={20}
              step={0.5}
              value={toxNm}
              onChange={(e) => {
                setToxNm(Number(e.target.value));
              }}
              className="w-full"
            />
          </label>
          <label>
            Na = 10^{naExp.toFixed(1)}
            <input
              type="range"
              min={15}
              max={18.5}
              step={0.1}
              value={naExp}
              onChange={(e) => {
                setNaExp(Number(e.target.value));
              }}
              className="w-full"
            />
          </label>
        </div>

        <div className="grid grid-cols-3 gap-2 rounded bg-slate-100 p-2 font-mono text-[11px] dark:bg-slate-800/60">
          <div>Vth = {mosCap.vth.toFixed(3)} V</div>
          <div>Cox = {mosCap.coxFfPerUm2.toFixed(2)} fF/µm²</div>
          <div>Wd = {mosCap.depletionWidthNm.toFixed(1)} nm</div>
        </div>
      </section>

      {/* PN Junction Calculator */}
      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-sm font-semibold">PN-Junction Depletion &amp; Capacitance</h3>

        <div className="rounded-lg bg-slate-950 p-4">
          <div className="flex h-20 overflow-hidden rounded border border-slate-700">
            <div className="flex flex-1 items-center justify-center bg-amber-500/20 text-amber-300">
              P-side
            </div>
            <div
              className="flex items-center justify-center bg-slate-700/70 text-[10px] text-slate-200"
              style={{ width: `${Math.min(70, Math.max(12, pn.totalWidthNm / 6))}%` }}
            >
              Wd = {pn.totalWidthNm.toFixed(1)} nm
            </div>
            <div className="flex flex-1 items-center justify-center bg-emerald-500/20 text-emerald-300">
              N-side
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label>
            Na = 10^{pnNaExp.toFixed(1)} cm⁻³
            <input
              type="range"
              min={15}
              max={19}
              step={0.1}
              value={pnNaExp}
              onChange={(e) => {
                setPnNaExp(Number(e.target.value));
              }}
              className="w-full"
            />
          </label>
          <label>
            Nd = 10^{pnNdExp.toFixed(1)} cm⁻³
            <input
              type="range"
              min={15}
              max={19}
              step={0.1}
              value={pnNdExp}
              onChange={(e) => {
                setPnNdExp(Number(e.target.value));
              }}
              className="w-full"
            />
          </label>
          <label>
            Reverse Bias Vr = {vRev.toFixed(2)} V
            <input
              type="range"
              min={0}
              max={5}
              step={0.1}
              value={vRev}
              onChange={(e) => {
                setVRev(Number(e.target.value));
              }}
              className="w-full"
            />
          </label>
          <label>
            Area = {areaUm2} µm²
            <input
              type="range"
              min={1}
              max={100}
              step={1}
              value={areaUm2}
              onChange={(e) => {
                setAreaUm2(Number(e.target.value));
              }}
              className="w-full"
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-2 rounded bg-slate-100 p-2 font-mono text-[11px] dark:bg-slate-800/60">
          <div>Vbi = {pn.vbiV.toFixed(3)} V</div>
          <div>
            xp / xn = {pn.xpNm.toFixed(1)} / {pn.xnNm.toFixed(1)} nm
          </div>
          <div>Cj/A = {pn.cjFfPerUm2.toFixed(3)} fF/µm²</div>
          <div>Cj_total = {pn.totalCapFf.toFixed(2)} fF</div>
        </div>
      </section>
    </div>
  );
}
