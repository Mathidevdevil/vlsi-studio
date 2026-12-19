import { Clock, Server, Sliders } from 'lucide-react';

interface RtlFloorplanParamsProps {
  readonly utilization: number;
  readonly aspectRatio: number;
  readonly clockPeriodNs: number;
  readonly topModule: string;
  readonly backendUrl: string;
  readonly backendStatus: 'idle' | 'online' | 'offline';
  readonly onChangeUtil: (v: number) => void;
  readonly onChangeAr: (v: number) => void;
  readonly onChangeClk: (v: number) => void;
  readonly onChangeTop: (v: string) => void;
  readonly onChangeUrl: (v: string) => void;
  readonly onPing: () => void;
}

export function RtlFloorplanParams({
  utilization,
  aspectRatio,
  clockPeriodNs,
  topModule,
  backendUrl,
  backendStatus,
  onChangeUtil,
  onChangeAr,
  onChangeClk,
  onChangeTop,
  onChangeUrl,
  onPing,
}: RtlFloorplanParamsProps) {
  return (
    <>
      <div className="grid grid-cols-3 gap-2 text-[11px]">
        <label className="block">
          <span className="inline-flex items-center gap-1 opacity-75">
            <Sliders className="h-3 w-3" /> Util (%)
          </span>
          <input
            type="number"
            min={20}
            max={95}
            value={utilization}
            onChange={(e) => {
              onChangeUtil(Number(e.target.value));
            }}
            className="eda-input mt-1 w-full rounded-[2px] border px-1.5 py-1 font-mono"
          />
        </label>
        <label className="block">
          <span className="eda-muted">Aspect Ratio</span>
          <input
            type="number"
            step={0.1}
            min={0.5}
            max={3.0}
            value={aspectRatio}
            onChange={(e) => {
              onChangeAr(Number(e.target.value));
            }}
            className="eda-input mt-1 w-full rounded-[2px] border px-1.5 py-1 font-mono"
          />
        </label>
        <label className="block">
          <span className="eda-muted inline-flex items-center gap-1">
            <Clock className="h-3 w-3" /> Clock (ns)
          </span>
          <input
            type="number"
            min={1}
            max={100}
            value={clockPeriodNs}
            onChange={(e) => {
              onChangeClk(Number(e.target.value));
            }}
            className="eda-input mt-1 w-full rounded-[2px] border px-1.5 py-1 font-mono"
          />
        </label>
      </div>

      <div className="grid grid-cols-2 gap-2 text-[11px]">
        <label className="block">
          <span className="eda-muted">Top Module</span>
          <input
            type="text"
            value={topModule}
            onChange={(e) => {
              onChangeTop(e.target.value);
            }}
            className="eda-input mt-1 w-full rounded-[2px] border px-2 py-1 font-mono"
          />
        </label>
        <label className="block">
          <span className="eda-muted inline-flex items-center gap-1">
            <Server className="h-3 w-3" /> OpenLane URL
            {backendStatus !== 'idle' && (
              <span className={backendStatus === 'online' ? 'text-emerald-400' : 'text-amber-400'}>
                ({backendStatus})
              </span>
            )}
          </span>
          <div className="mt-1 flex gap-1">
            <input
              type="url"
              value={backendUrl}
              onChange={(e) => {
                onChangeUrl(e.target.value);
              }}
              placeholder="http://localhost:8080"
              className="eda-input min-w-0 flex-1 rounded-[2px] border px-2 py-1 font-mono"
            />
            <button
              type="button"
              onClick={onPing}
              className="eda-input eda-hover rounded-[2px] border px-2 py-1 text-[10px] font-medium"
            >
              Ping
            </button>
          </div>
        </label>
      </div>
    </>
  );
}
