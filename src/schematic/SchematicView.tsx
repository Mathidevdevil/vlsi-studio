import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AddSchInstanceCmd,
  AddSchLabelCmd,
  AddWireCmd,
  CreateSymbolDefCmd,
  DeleteSchItemsCmd,
  UpdateSchInstanceCmd,
} from './commands';
import { compileSchematicSheet, computeWireJunctions } from './netlister';
import { SchematicInspector } from './SchematicInspector';
import { SchematicPalette } from './SchematicPalette';
import { SchematicSvgCanvas } from './SchematicSvgCanvas';
import { useSchematicStore } from './schematicStore';
import { SchematicToolbar } from './SchematicToolbar';
import { SCHEMATIC_GRID, defaultPropertiesForKind } from './symbols';
import type { SchematicInstance, SchematicProject, SymbolKind } from './types';

let schIdSeq = 0;
const nextSchId = (p: string) => `${p}_${Date.now().toString(36)}_${++schIdSeq}`;
const snapSch = (v: number) => Math.round(v / SCHEMATIC_GRID) * SCHEMATIC_GRID;

export function SchematicView() {
  const project = useSchematicStore((s) => s.project);
  const activeTool = useSchematicStore((s) => s.activeTool);
  const placingKind = useSchematicStore((s) => s.placingKind);
  const placingSubcktName = useSchematicStore((s) => s.placingSubcktName);
  const selectedIds = useSchematicStore((s) => s.selectedIds);
  const highlightedNet = useSchematicStore((s) => s.highlightedNet);
  const canUndo = useSchematicStore((s) => s.canUndo);
  const canRedo = useSchematicStore((s) => s.canRedo);

  const setTool = useSchematicStore((s) => s.setTool);
  const startPlacing = useSchematicStore((s) => s.startPlacing);
  const setActiveSheet = useSchematicStore((s) => s.setActiveSheet);
  const createSheet = useSchematicStore((s) => s.createSheet);
  const setSelectedIds = useSchematicStore((s) => s.setSelectedIds);
  const executeCommand = useSchematicStore((s) => s.executeCommand);
  const undo = useSchematicStore((s) => s.undo);
  const redo = useSchematicStore((s) => s.redo);
  const loadProject = useSchematicStore((s) => s.loadProject);

  const [pan, setPan] = useState({ x: 0, y: 0, zoom: 1 });
  const [wireStart, setWireStart] = useState<{ x: number; y: number } | null>(null);
  const [cursorPt, setCursorPt] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragOffset, setDragOffset] = useState<{ id: string; x: number; y: number } | null>(null);
  const dragRef = useRef<{
    kind: 'pan' | 'move';
    startClient: { x: number; y: number };
    origPan?: { x: number; y: number };
    instOrig?: SchematicInstance;
  } | null>(null);

  const sheet = project.sheets[project.activeSheetName];
  const junctions = useMemo(() => (sheet ? computeWireJunctions(sheet) : []), [sheet]);
  const compiled = useMemo(
    () => (sheet ? compileSchematicSheet(project, sheet.name) : null),
    [project, sheet],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
      if (e.key === 'Escape') {
        setWireStart(null);
        setTool('select');
      } else if (e.key.toLowerCase() === 'r' && sheet && selectedIds.length > 0) {
        e.preventDefault();
        for (const id of selectedIds) {
          const inst = sheet.instances.find((i) => i.id === id);
          if (inst) {
            executeCommand(
              new UpdateSchInstanceCmd(sheet.name, {
                ...inst,
                rotation: ((inst.rotation + 90) % 360) as 0 | 90 | 180 | 270,
              }),
            );
          }
        }
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && sheet && selectedIds.length > 0) {
        e.preventDefault();
        executeCommand(new DeleteSchItemsCmd(sheet.name, new Set(selectedIds)));
        setSelectedIds([]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [executeCommand, selectedIds, setSelectedIds, setTool, sheet]);

  const toWorld = (e: React.MouseEvent<SVGSVGElement>): { x: number; y: number } => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: snapSch((e.clientX - rect.left - pan.x) / pan.zoom),
      y: snapSch((e.clientY - rect.top - pan.y) / pan.zoom),
    };
  };

  const onSvgMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!sheet) return;
    if (e.button === 1 || e.altKey) {
      dragRef.current = {
        kind: 'pan',
        startClient: { x: e.clientX, y: e.clientY },
        origPan: { x: pan.x, y: pan.y },
      };
      return;
    }
    const pt = toWorld(e);

    if (activeTool === 'place' && placingKind) {
      const prefixMap: Record<SymbolKind, string> = {
        nmos: 'M',
        pmos: 'M',
        res: 'R',
        cap: 'C',
        ind: 'L',
        vsrc: 'V',
        isrc: 'I',
        diode: 'D',
        gnd: 'GND',
        vdd: 'VDD',
        port: 'P',
        subckt: 'X',
      };
      executeCommand(
        new AddSchInstanceCmd(sheet.name, {
          id: nextSchId('si'),
          refDes: `${prefixMap[placingKind]}${sheet.instances.length + 1}`,
          kind: placingKind,
          x: pt.x,
          y: pt.y,
          rotation: 0,
          mirrorX: false,
          properties: defaultPropertiesForKind(placingKind),
          ...(placingSubcktName ? { subcktName: placingSubcktName } : {}),
        }),
      );
      setTool('select');
      return;
    }

    if (activeTool === 'label') {
      const name = window.prompt('Net label name:', 'NET1');
      if (name && name.trim()) {
        executeCommand(
          new AddSchLabelCmd(sheet.name, {
            id: nextSchId('sl'),
            x: pt.x,
            y: pt.y,
            name: name.trim(),
          }),
        );
      }
      return;
    }

    if (activeTool === 'wire') {
      if (!wireStart) {
        setWireStart(pt);
      } else {
        if (wireStart.x !== pt.x && wireStart.y !== pt.y) {
          executeCommand(
            new AddWireCmd(sheet.name, {
              id: nextSchId('w'),
              x1: wireStart.x,
              y1: wireStart.y,
              x2: pt.x,
              y2: wireStart.y,
            }),
          );
          executeCommand(
            new AddWireCmd(sheet.name, {
              id: nextSchId('w'),
              x1: pt.x,
              y1: wireStart.y,
              x2: pt.x,
              y2: pt.y,
            }),
          );
        } else if (wireStart.x !== pt.x || wireStart.y !== pt.y) {
          executeCommand(
            new AddWireCmd(sheet.name, {
              id: nextSchId('w'),
              x1: wireStart.x,
              y1: wireStart.y,
              x2: pt.x,
              y2: pt.y,
            }),
          );
        }
        setWireStart(null);
      }
      return;
    }

    setSelectedIds([]);
  };

  const rotateOrMirrorSelected = (op: 'rotate' | 'mirror' | 'copy') => {
    if (!sheet) return;
    const inst = sheet.instances.find((i) => selectedIds.includes(i.id));
    if (!inst) return;
    if (op === 'rotate') {
      const nextRot = ((inst.rotation + 90) % 360) as 0 | 90 | 180 | 270;
      executeCommand(
        new UpdateSchInstanceCmd(sheet.name, { ...inst, rotation: nextRot }, 'Rotate symbol'),
      );
    } else if (op === 'mirror') {
      executeCommand(
        new UpdateSchInstanceCmd(sheet.name, { ...inst, mirrorX: !inst.mirrorX }, 'Mirror symbol'),
      );
    } else {
      executeCommand(
        new AddSchInstanceCmd(sheet.name, {
          ...inst,
          id: nextSchId('si'),
          refDes: `${inst.refDes}_c`,
          x: inst.x + 40,
          y: inst.y + 40,
        }),
      );
    }
  };

  const createSymbolFromCurrent = () => {
    if (!sheet || !compiled) return;
    const ports = compiled.netlist.ports.filter((p) => p !== 'VDD' && p !== 'VSS');
    const pins = (ports.length > 0 ? ports : ['IN', 'OUT']).map((name, idx) => ({
      name,
      dx: idx % 2 === 0 ? -40 : 40,
      dy: -20 + Math.floor(idx / 2) * 20,
    }));
    executeCommand(new CreateSymbolDefCmd({ name: sheet.name, pins, sheetName: sheet.name }));
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.activeSheetName}.sch.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const parsed = JSON.parse(await f.text()) as SchematicProject;
    if (parsed.activeSheetName) loadProject(parsed);
    e.target.value = '';
  };

  return (
    <div className="flex h-[calc(100vh-52px)] flex-col overflow-hidden">
      <SchematicToolbar
        project={project}
        activeTool={activeTool}
        canUndo={canUndo}
        canRedo={canRedo}
        onSetTool={setTool}
        onClearWire={() => {
          setWireStart(null);
        }}
        onRotate={() => {
          rotateOrMirrorSelected('rotate');
        }}
        onMirror={() => {
          rotateOrMirrorSelected('mirror');
        }}
        onCopy={() => {
          rotateOrMirrorSelected('copy');
        }}
        onUndo={undo}
        onRedo={redo}
        onSelectSheet={setActiveSheet}
        onNewSheet={() => {
          const nm = window.prompt('New sheet name:', 'MY_CELL');
          if (nm) createSheet(nm);
        }}
        onCreateSymbol={createSymbolFromCurrent}
        onExportJson={exportJson}
        onImportJson={(e) => {
          void importJson(e);
        }}
      />

      <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-12">
        <SchematicPalette
          placingKind={placingKind}
          customSymbols={project.customSymbols}
          onPlace={startPlacing}
        />

        <SchematicSvgCanvas
          project={project}
          sheet={sheet}
          activeTool={activeTool}
          selectedIds={selectedIds}
          highlightedNet={highlightedNet}
          wireNetMap={compiled?.wireNetMap ?? {}}
          junctions={junctions}
          pan={pan}
          wireStart={wireStart}
          cursorPt={cursorPt}
          dragOffset={dragOffset}
          onSvgMouseDown={onSvgMouseDown}
          onSvgMouseMove={(e) => {
            setCursorPt(toWorld(e));
            const drag = dragRef.current;
            if (!drag) return;
            if (drag.kind === 'pan' && drag.origPan) {
              setPan({
                ...pan,
                x: drag.origPan.x + (e.clientX - drag.startClient.x),
                y: drag.origPan.y + (e.clientY - drag.startClient.y),
              });
            } else if (drag.kind === 'move' && drag.instOrig) {
              const dx = snapSch((e.clientX - drag.startClient.x) / pan.zoom);
              const dy = snapSch((e.clientY - drag.startClient.y) / pan.zoom);
              setDragOffset({
                id: drag.instOrig.id,
                x: drag.instOrig.x + dx,
                y: drag.instOrig.y + dy,
              });
            }
          }}
          onSvgMouseUp={() => {
            const drag = dragRef.current;
            dragRef.current = null;
            if (drag?.kind === 'move' && drag.instOrig && dragOffset && sheet) {
              if (dragOffset.x !== drag.instOrig.x || dragOffset.y !== drag.instOrig.y) {
                executeCommand(
                  new UpdateSchInstanceCmd(sheet.name, {
                    ...drag.instOrig,
                    x: dragOffset.x,
                    y: dragOffset.y,
                  }),
                );
              }
            }
            setDragOffset(null);
          }}
          onSvgWheel={(e) => {
            setPan((p) => ({
              ...p,
              zoom: Math.max(0.4, Math.min(3, p.zoom * (e.deltaY < 0 ? 1.1 : 0.9))),
            }));
          }}
          onSelectWireOrLabel={(id) => {
            setSelectedIds([id]);
          }}
          onStartMoveInstance={(e, inst) => {
            if (activeTool === 'wire' || activeTool === 'label' || activeTool === 'place') {
              return;
            }
            e.stopPropagation();
            setSelectedIds([inst.id]);
            dragRef.current = {
              kind: 'move',
              startClient: { x: e.clientX, y: e.clientY },
              instOrig: inst,
            };
          }}
        />

        <div className="min-h-0 md:col-span-3">
          <SchematicInspector />
        </div>
      </div>
    </div>
  );
}
