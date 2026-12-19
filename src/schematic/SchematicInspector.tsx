import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Play, ShieldCheck, Trash2 } from 'lucide-react';
import { extractCellNetlistAsync } from '../workers/extractClient';
import { runLvsAsync } from '../workers/lvsClient';
import type { LvsReport } from '../lvs/types';
import { useLayoutStore, zoomViewportToRect } from '../layout/layoutStore';
import { useDesignStore } from '../store/designStore';
import { DeleteSchItemsCmd, UpdateSchInstanceCmd } from './commands';
import { compileSchematicSheet } from './netlister';
import { useSchematicStore } from './schematicStore';

export function SchematicInspector() {
  const project = useSchematicStore((s) => s.project);
  const selectedIds = useSchematicStore((s) => s.selectedIds);
  const executeCommand = useSchematicStore((s) => s.executeCommand);
  const setSelectedIds = useSchematicStore((s) => s.setSelectedIds);
  const setHighlightedNet = useSchematicStore((s) => s.setHighlightedNet);

  const library = useDesignStore((s) => s.library);
  const tech = useDesignStore((s) => s.tech);
  const activeCellName = useDesignStore((s) => s.activeCellName);
  const setActiveTab = useDesignStore((s) => s.setActiveTab);
  const setSimulatorNetlist = useDesignStore((s) => s.setSimulatorNetlist);

  const setViewport = useLayoutStore((s) => s.setViewport);
  const setDrcMarkers = useLayoutStore((s) => s.setDrcMarkers);

  const [tab, setTab] = useState<'props' | 'erc' | 'lvs'>('props');
  const [lvsCell, setLvsCell] = useState(
    library.cells[project.activeSheetName] ? project.activeSheetName : activeCellName,
  );
  const [wlTol, setWlTol] = useState(5);
  const [lvsReport, setLvsReport] = useState<LvsReport | null>(null);
  const [lvsRunning, setLvsRunning] = useState(false);

  useEffect(() => {
    if (library.cells[project.activeSheetName]) {
      setLvsCell(project.activeSheetName);
    } else if (library.cells[activeCellName]) {
      setLvsCell(activeCellName);
    }
  }, [project.activeSheetName, activeCellName, library.cells]);

  const sheet = project.sheets[project.activeSheetName];
  const selectedInst = sheet?.instances.find((i) => selectedIds.includes(i.id));
  const compiled = sheet ? compileSchematicSheet(project, sheet.name) : null;

  const updateProp = (key: string, val: string) => {
    if (!sheet || !selectedInst) return;
    executeCommand(
      new UpdateSchInstanceCmd(sheet.name, {
        ...selectedInst,
        properties: { ...selectedInst.properties, [key]: val },
      }),
    );
  };

  const runLvs = async () => {
    if (!compiled) return;
    setLvsRunning(true);
    try {
      const targetLayout = library.cells[lvsCell] ? lvsCell : activeCellName;
      const layNetlist = await extractCellNetlistAsync(library, targetLayout, tech, false);
      const report = await runLvsAsync(layNetlist, compiled.netlist, { wlTolerancePct: wlTol });
      setLvsReport(report);
    } finally {
      setLvsRunning(false);
    }
  };

  const handleSimulate = () => {
    if (!compiled) return;
    setSimulatorNetlist(compiled.fullSpiceSimText);
    setActiveTab('simulate');
  };

  return (
    <aside className="eda-panel flex h-full flex-col border-l">
      <div className="eda-surface grid grid-cols-3 border-b text-xs font-medium">
        {(
          [
            ['props', 'Props'],
            ['erc', `ERC (${compiled?.ercIssues.length ?? 0})`],
            ['lvs', 'LVS'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setTab(id);
            }}
            className={`border-b-2 py-2 text-[11px] transition ${
              tab === id
                ? 'border-[var(--vlsi-accent)] font-semibold text-[var(--vlsi-text)]'
                : 'eda-muted border-transparent hover:text-[var(--vlsi-text)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2.5 text-xs">
        <button
          type="button"
          onClick={handleSimulate}
          className="mb-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-[2px] border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 font-semibold text-emerald-400 hover:bg-emerald-500/25"
        >
          <Play className="h-3.5 w-3.5" />
          Simulate Schematic
        </button>

        {tab === 'props' && (
          <div className="space-y-2.5">
            {selectedIds.length > 0 && sheet && (
              <button
                type="button"
                onClick={() => {
                  executeCommand(new DeleteSchItemsCmd(sheet.name, new Set(selectedIds)));
                  setSelectedIds([]);
                }}
                className="inline-flex items-center gap-1 rounded-[2px] border border-rose-500/40 bg-rose-500/10 px-2.5 py-1 text-rose-400 hover:bg-rose-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Selected ({selectedIds.length})
              </button>
            )}

            {selectedInst && sheet ? (
              <div className="space-y-2">
                <label className="block">
                  <span className="eda-muted text-[11px]">RefDes</span>
                  <input
                    type="text"
                    value={selectedInst.refDes}
                    onChange={(e) => {
                      executeCommand(
                        new UpdateSchInstanceCmd(sheet.name, {
                          ...selectedInst,
                          refDes: e.target.value,
                        }),
                      );
                    }}
                    className="eda-input mt-1 w-full rounded-[2px] border px-2 py-1 font-mono"
                  />
                </label>

                {Object.entries(selectedInst.properties).map(([k, v]) => (
                  <label key={k} className="block">
                    <span className="eda-muted text-[11px]">{k}</span>
                    <input
                      type="text"
                      value={v}
                      onChange={(e) => {
                        updateProp(k, e.target.value);
                      }}
                      className="eda-input mt-1 w-full rounded-[2px] border px-2 py-1 font-mono"
                    />
                  </label>
                ))}
              </div>
            ) : (
              <p className="eda-muted">Select a symbol to edit SI parameters or model.</p>
            )}

            {compiled && (
              <div>
                <div className="eda-muted mb-1 text-[10px] font-semibold uppercase tracking-wider">
                  Generated Subcircuit
                </div>
                <pre
                  style={{ backgroundColor: 'var(--vlsi-code-bg)' }}
                  className="max-h-48 overflow-auto rounded-[2px] border border-[var(--vlsi-border)] p-2 font-mono text-[10px]"
                >
                  {compiled.netlist.spiceText}
                </pre>
              </div>
            )}
          </div>
        )}

        {tab === 'erc' && compiled && (
          <div className="space-y-2">
            {compiled.ercIssues.length === 0 ? (
              <div className="flex items-center gap-2 rounded border border-emerald-500/40 bg-emerald-500/10 p-2 text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                ERC Clean (0 issues)
              </div>
            ) : (
              compiled.ercIssues.map((iss) => (
                <div
                  key={iss.id}
                  className={`rounded border p-2 ${
                    iss.severity === 'error'
                      ? 'border-red-500/40 bg-red-500/10 text-red-400'
                      : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                  }`}
                >
                  <div className="font-semibold uppercase">{iss.kind}</div>
                  <div>{iss.message}</div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'lvs' && (
          <div className="space-y-3">
            <label className="block">
              <span className="eda-muted text-[11px]">Layout Cell</span>
              <select
                value={lvsCell}
                onChange={(e) => {
                  setLvsCell(e.target.value);
                }}
                className="eda-input mt-1 w-full rounded-[2px] border px-2 py-1.5 font-mono"
              >
                {Object.keys(library.cells).map((nm) => (
                  <option key={nm} value={nm} className="bg-[var(--vlsi-surface)]">
                    {nm}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center justify-between">
              <span className="eda-muted text-[11px]">W/L Tolerance (%)</span>
              <input
                type="number"
                min={0}
                max={100}
                value={wlTol}
                onChange={(e) => {
                  setWlTol(Number(e.target.value));
                }}
                className="eda-input w-16 rounded-[2px] border px-2 py-0.5 font-mono"
              />
            </label>
            <button
              type="button"
              disabled={lvsRunning}
              onClick={() => {
                void runLvs();
              }}
              className="eda-active-chip inline-flex w-full items-center justify-center gap-1.5 rounded-[2px] border px-3 py-1.5 font-semibold hover:brightness-110"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {lvsRunning ? 'Comparing...' : 'Run LVS'}
            </button>

            {lvsReport && (
              <div className="space-y-2">
                <div
                  className={`flex items-center gap-2 rounded border p-2 ${
                    lvsReport.status === 'MATCH'
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
                      : 'border-red-500/40 bg-red-500/10 text-red-400'
                  }`}
                >
                  {lvsReport.status === 'MATCH' ? (
                    <CheckCircle2 className="h-4 w-4" />
                  ) : (
                    <AlertTriangle className="h-4 w-4" />
                  )}
                  <div>
                    <div className="font-bold">LVS {lvsReport.status}</div>
                    <div className="text-[10px]">
                      Layout: {lvsReport.layoutCounts.devices} dev / {lvsReport.layoutCounts.nets}{' '}
                      nets | Sch: {lvsReport.schematicCounts.devices} dev /{' '}
                      {lvsReport.schematicCounts.nets} nets
                    </div>
                  </div>
                </div>

                {lvsReport.mismatches.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      if (m.schematicDeviceId && sheet) {
                        const inst = sheet.instances.find((i) => i.refDes === m.schematicDeviceId);
                        if (inst) setSelectedIds([inst.id]);
                      }
                      if (m.schematicNetName) setHighlightedNet(m.schematicNetName);
                      if (m.layoutBBox && m.layoutBBox.x2 > m.layoutBBox.x1) {
                        setDrcMarkers([{ rect: m.layoutBBox, color: '#facc15', label: m.kind }]);
                        setViewport(zoomViewportToRect(m.layoutBBox));
                      }
                    }}
                    className="w-full rounded border border-red-500/30 p-2 text-left text-[11px] text-red-300 hover:bg-red-500/10"
                  >
                    {m.message}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
