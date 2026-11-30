import { useMemo, useState } from 'react';
import { HelpCircle } from 'lucide-react';
import { useDesignStore } from '../store/designStore';
import { BandAndPnView } from './BandAndPnView';
import { computeMosfetPhysicsPlots } from './equations';
import { Layout3DStackView } from './Layout3DStackView';
import { Mosfet3DScene } from './Mosfet3DScene';
import { PhysicsHelpModal } from './PhysicsHelpModal';

function CurveChart({
  title,
  xLabel,
  xValues,
  series,
  opX,
  opY,
}: {
  readonly title: string;
  readonly xLabel: string;
  readonly xValues: readonly number[];
  readonly series: ReadonlyArray<{
    readonly label: string;
    readonly color: string;
    readonly yValues: readonly number[];
  }>;
  readonly opX: number;
  readonly opY: number;
}) {
  const maxX = Math.max(0.1, ...xValues);
  const maxY = Math.max(0.05, ...series.flatMap((s) => s.yValues), opY);
  const mapX = (x: number) => 38 + (x / maxX) * 245;
  const mapY = (y: number) => 145 - (Math.max(0, y) / maxY) * 120;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-1 flex items-center justify-between text-xs font-semibold">
        <span>{title}</span>
        <span className="font-mono text-[11px] text-amber-400">
          OP: ({opX.toFixed(2)}V, {opY.toFixed(3)}mA)
        </span>
      </div>
      <svg viewBox="0 0 300 170" className="w-full rounded bg-slate-950">
        <line x1={38} y1={20} x2={38} y2={145} stroke="#475569" strokeWidth={1} />
        <line x1={38} y1={145} x2={285} y2={145} stroke="#475569" strokeWidth={1} />
        {series.map((s) => {
          const pts = xValues
            .map((x, idx) => `${mapX(x).toFixed(1)},${mapY(s.yValues[idx] ?? 0).toFixed(1)}`)
            .join(' ');
          return (
            <polyline key={s.label} points={pts} fill="none" stroke={s.color} strokeWidth={1.8} />
          );
        })}
        <circle
          cx={mapX(opX)}
          cy={mapY(opY)}
          r={4.5}
          fill="#facc15"
          stroke="#000"
          strokeWidth={1}
        />
        <text x={160} y={163} textAnchor="middle" fill="#94a3b8" fontSize={10}>
          {xLabel} (V)
        </text>
        <text
          x={12}
          y={85}
          textAnchor="middle"
          fill="#94a3b8"
          fontSize={10}
          transform="rotate(-90 12 85)"
        >
          Id (mA)
        </text>
      </svg>
    </div>
  );
}

const FAMILY_COLORS = ['#64748b', '#38bdf8', '#34d399', '#f472b6'];

export function PhysicsView() {
  const activeCellName = useDesignStore((s) => s.activeCellName);
  const subTab = useDesignStore((s) => s.physicsSubTab);
  const setSubTab = useDesignStore((s) => s.setPhysicsSubTab);
  const [helpOpen, setHelpOpen] = useState(false);

  const [wUm, setWUm] = useState(1.8);
  const [lUm, setLUm] = useState(0.18);
  const [toxNm, setToxNm] = useState(4.1);
  const [vgs, setVgs] = useState(1.2);
  const [vds, setVds] = useState(1.2);
  const [dopingExp, setDopingExp] = useState(17.0);
  const [shortChannel, setShortChannel] = useState(false);

  const plots = useMemo(
    () =>
      computeMosfetPhysicsPlots({
        wUm,
        lUm,
        toxNm,
        vgs,
        vds,
        dopingCm3: Math.pow(10, dopingExp),
        shortChannel,
      }),
    [dopingExp, lUm, shortChannel, toxNm, vds, vgs, wUm],
  );

  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1 rounded-lg border border-slate-200 bg-white p-1 text-xs dark:border-slate-800 dark:bg-slate-900">
          {(
            [
              ['mosfet', '3D MOSFET & IV Curves'],
              ['bands', 'MOS-Cap Bands & PN Junction'],
              ['stack', '3D Layout Stack'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setSubTab(id);
              }}
              className={`rounded-md px-3 py-1.5 font-medium transition ${
                subTab === id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSubTab('stack');
            }}
            className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 font-mono text-[11px] text-emerald-500 hover:bg-emerald-500/20"
            title="Inspect active cell in 3D Layout Stack"
          >
            3D Cell: {activeCellName}
          </button>
          <button
            type="button"
            onClick={() => {
              setHelpOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <HelpCircle className="h-4 w-4 text-blue-400" />
            Equations Help
          </button>
        </div>
      </div>

      {subTab === 'mosfet' && (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">3D MOSFET Cross-Section</h2>
              <span
                className={`rounded-full px-2.5 py-0.5 font-semibold uppercase ${
                  plots.region === 'saturation'
                    ? 'bg-emerald-500/20 text-emerald-400'
                    : plots.region === 'triode'
                      ? 'bg-amber-500/20 text-amber-400'
                      : 'bg-slate-500/20 text-slate-300'
                }`}
              >
                {plots.region}
              </span>
            </div>

            <Mosfet3DScene
              wUm={wUm}
              lUm={lUm}
              toxNm={toxNm}
              vgs={vgs}
              vds={vds}
              vthV={plots.vthV}
              region={plots.region}
            />

            <div className="grid grid-cols-2 gap-3">
              <label>
                W = {wUm.toFixed(2)} µm
                <input
                  type="range"
                  min={0.27}
                  max={5.0}
                  step={0.05}
                  value={wUm}
                  onChange={(e) => {
                    setWUm(Number(e.target.value));
                  }}
                  className="w-full"
                />
              </label>
              <label>
                L = {lUm.toFixed(2)} µm
                <input
                  type="range"
                  min={0.18}
                  max={2.0}
                  step={0.02}
                  value={lUm}
                  onChange={(e) => {
                    setLUm(Number(e.target.value));
                  }}
                  className="w-full"
                />
              </label>
              <label>
                tox = {toxNm.toFixed(1)} nm
                <input
                  type="range"
                  min={2.0}
                  max={15.0}
                  step={0.2}
                  value={toxNm}
                  onChange={(e) => {
                    setToxNm(Number(e.target.value));
                  }}
                  className="w-full"
                />
              </label>
              <label>
                Na = 10^{dopingExp.toFixed(1)}
                <input
                  type="range"
                  min={16}
                  max={18.5}
                  step={0.1}
                  value={dopingExp}
                  onChange={(e) => {
                    setDopingExp(Number(e.target.value));
                  }}
                  className="w-full"
                />
              </label>
              <label>
                Vgs = {vgs.toFixed(2)} V
                <input
                  type="range"
                  min={0}
                  max={1.8}
                  step={0.05}
                  value={vgs}
                  onChange={(e) => {
                    setVgs(Number(e.target.value));
                  }}
                  className="w-full"
                />
              </label>
              <label>
                Vds = {vds.toFixed(2)} V
                <input
                  type="range"
                  min={0}
                  max={1.8}
                  step={0.05}
                  value={vds}
                  onChange={(e) => {
                    setVds(Number(e.target.value));
                  }}
                  className="w-full"
                />
              </label>
            </div>

            <div className="flex items-center justify-between pt-1">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={shortChannel}
                  onChange={(e) => {
                    setShortChannel(e.target.checked);
                  }}
                />
                Short-channel saturation
              </label>
              <span className="font-mono text-[11px] text-slate-400">
                Vth={plots.vthV.toFixed(3)}V · gm={plots.gmMs.toFixed(2)}mS
              </span>
            </div>
          </div>

          <div className="grid gap-4 lg:col-span-7">
            <CurveChart
              title="Id vs Vds (Family of Vgs = 0.6, 1.0, 1.4, 1.8 V)"
              xLabel="Vds"
              xValues={plots.vdsGrid}
              series={plots.idVdsFamilies.map((f, i) => ({
                label: `Vgs=${f.vgsLabel}V`,
                color: FAMILY_COLORS[i % FAMILY_COLORS.length] ?? '#38bdf8',
                yValues: f.idsMa,
              }))}
              opX={vds}
              opY={plots.idsMa}
            />
            <CurveChart
              title={`Id vs Vgs (at Vds = ${vds.toFixed(2)} V)`}
              xLabel="Vgs"
              xValues={plots.vgsGrid}
              series={[{ label: 'Id(Vgs)', color: '#38bdf8', yValues: plots.idVgsCurveMa }]}
              opX={vgs}
              opY={plots.idsMa}
            />
          </div>
        </div>
      )}

      {subTab === 'bands' && <BandAndPnView />}
      {subTab === 'stack' && <Layout3DStackView />}

      <PhysicsHelpModal
        open={helpOpen}
        onClose={() => {
          setHelpOpen(false);
        }}
      />
    </div>
  );
}
