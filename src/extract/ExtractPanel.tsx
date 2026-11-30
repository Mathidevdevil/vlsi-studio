import { useEffect, useState } from 'react';
import { Play, Send, Zap } from 'lucide-react';
import { rectIntersects, shapeBoundingBox } from '../core';
import { useLayoutStore } from '../layout/layoutStore';
import { useDesignStore } from '../store/designStore';
import { extractCellNetlistAsync } from '../workers/extractClient';
import type { ExtractedNet, ExtractedNetlist } from './types';

export function ExtractPanel() {
  const library = useDesignStore((s) => s.library);
  const tech = useDesignStore((s) => s.tech);
  const activeCellName = useDesignStore((s) => s.activeCellName);
  const setSimulatorNetlist = useDesignStore((s) => s.setSimulatorNetlist);
  const setActiveTab = useDesignStore((s) => s.setActiveTab);

  const selectedItems = useLayoutStore((s) => s.selectedItems);
  const highlightedNetName = useLayoutStore((s) => s.highlightedNetName);
  const setHighlightedNet = useLayoutStore((s) => s.setHighlightedNet);

  const [includeParasitics, setIncludeParasitics] = useState(true);
  const [running, setRunning] = useState(false);
  const [netlist, setNetlist] = useState<ExtractedNetlist | null>(null);

  const runExtraction = async () => {
    setRunning(true);
    try {
      const res = await extractCellNetlistAsync(library, activeCellName, tech, includeParasitics);
      setNetlist(res);
    } finally {
      setRunning(false);
    }
  };

  const highlightNet = (net: ExtractedNet | null) => {
    if (!net) {
      setHighlightedNet(null, []);
      return;
    }
    setHighlightedNet(
      net.name,
      net.shapes.map((s) => s.rect),
    );
  };

  // Shape -> Net reverse highlighting when a shape is selected on the canvas
  useEffect(() => {
    if (!netlist) return;
    const cell = library.cells[activeCellName];
    const firstShapeSel = selectedItems.find((i) => i.kind === 'shape');
    if (!cell || !firstShapeSel) return;
    const shape = cell.shapes.find((s) => s.id === firstShapeSel.id);
    if (!shape) return;
    const sBox = shapeBoundingBox(shape);
    const matchingNet = netlist.nets.find((n) =>
      n.shapes.some((ns) => ns.layer === shape.layer && rectIntersects(ns.rect, sBox, true)),
    );
    if (matchingNet && matchingNet.name !== highlightedNetName) {
      setHighlightedNet(
        matchingNet.name,
        matchingNet.shapes.map((s) => s.rect),
      );
    }
  }, [activeCellName, highlightedNetName, library, netlist, selectedItems, setHighlightedNet]);

  const sendToSimulator = () => {
    if (!netlist) return;
    const harness = [
      netlist.spiceText,
      '',
      `* Top-level testbench for ${netlist.cellName}`,
      `X1 ${netlist.ports.join(' ')} ${netlist.cellName}`,
      'Vdd VDD 0 DC 1.8',
      'Vss VSS 0 DC 0',
      ...(netlist.ports.includes('A') ? ['Va A 0 PULSE(0 1.8 0 50p 50p 2n 4n)'] : []),
      ...(netlist.ports.includes('B') ? ['Vb B 0 DC 1.8'] : []),
      '.tran 50p 10n',
      '.end',
    ].join('\n');
    setSimulatorNetlist(harness);
    setActiveTab('simulate');
  };

  return (
    <div className="flex flex-col gap-3 p-3 text-xs">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          data-tour="run-extract-btn"
          disabled={running}
          onClick={() => {
            void runExtraction();
          }}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
        >
          <Play className="h-3.5 w-3.5" />
          {running ? 'Extracting...' : 'Extract'}
        </button>
        {netlist && (
          <button
            type="button"
            onClick={sendToSimulator}
            title="Send extracted netlist to SPICE Simulator"
            className="inline-flex items-center gap-1 rounded bg-blue-600 px-2.5 py-1.5 font-medium text-white hover:bg-blue-500"
          >
            <Send className="h-3.5 w-3.5" />
            Sim
          </button>
        )}
      </div>

      <label className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
        <span>Include Parasitic R / C</span>
        <input
          type="checkbox"
          checked={includeParasitics}
          onChange={(e) => {
            setIncludeParasitics(e.target.checked);
          }}
        />
      </label>

      {netlist && (
        <>
          <div className="grid grid-cols-3 gap-1.5 rounded border border-slate-200 p-2 text-center dark:border-slate-800">
            <div>
              <div className="text-[10px] text-slate-400">Devices</div>
              <div className="font-mono font-semibold">{netlist.devices.length}</div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400">Nets</div>
              <div className="font-mono font-semibold">{netlist.nets.length}</div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400">Time</div>
              <div className="font-mono font-semibold">{netlist.elapsedMs}ms</div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <span>Nets (click to highlight)</span>
              {highlightedNetName && (
                <button
                  type="button"
                  onClick={() => {
                    highlightNet(null);
                  }}
                  className="text-blue-400 hover:underline"
                >
                  Clear
                </button>
              )}
            </div>
            <ul className="mt-1 max-h-32 divide-y divide-slate-200 overflow-y-auto rounded border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {netlist.nets.map((net) => (
                <li key={net.name}>
                  <button
                    type="button"
                    onClick={() => {
                      highlightNet(highlightedNetName === net.name ? null : net);
                    }}
                    className={`flex w-full items-center justify-between px-2 py-1 text-left font-mono text-[11px] ${
                      highlightedNetName === net.name
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <span className="flex items-center gap-1">
                      <Zap className="h-3 w-3 text-amber-400" />
                      {net.name}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {net.totalCapFf.toFixed(2)}fF
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              MOSFETs ({netlist.devices.length})
            </div>
            <div className="mt-1 max-h-28 space-y-1 overflow-y-auto font-mono text-[10px]">
              {netlist.devices.map((d) => (
                <div
                  key={d.id}
                  className="rounded border border-slate-200 px-2 py-1 dark:border-slate-800"
                >
                  <span className="font-semibold text-blue-400">{d.id}</span> ({d.type}) W={d.wNm}nm
                  L={d.lNm}nm | D:{d.drainNet} G:{d.gateNet} S:{d.sourceNet} B:{d.bodyNet}
                </div>
              ))}
            </div>
          </div>

          <div>
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              SPICE Netlist
            </div>
            <pre className="mt-1 max-h-36 overflow-auto rounded border border-slate-200 bg-slate-950 p-2 font-mono text-[10px] text-slate-200 dark:border-slate-800">
              {netlist.spiceText}
            </pre>
          </div>
        </>
      )}
    </div>
  );
}
