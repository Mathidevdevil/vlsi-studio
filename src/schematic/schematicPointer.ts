import { AddSchInstanceCmd, AddSchLabelCmd, AddWireCmd, UpdateSchInstanceCmd } from './commands';
import type { SchematicCommand } from './commands';
import type { SchematicTool } from './schematicStore';
import { defaultPropertiesForKind } from './symbols';
import type { SchematicInstance, SchematicProject, SchematicSheet, SymbolKind } from './types';
import {
  hitTestSchematic,
  normalizeSchRect,
  selectSchematicByBox,
  type SampledSchPoint,
  type SchRect,
  type SchematicCamera,
} from './viewport';

let schIdSeq = 0;
export const nextSchId = (p: string): string => `${p}_${Date.now().toString(36)}_${++schIdSeq}`;

export type SchInteraction =
  | { readonly mode: 'idle' }
  | {
      readonly mode: 'panning';
      readonly startCss: { readonly x: number; readonly y: number };
      readonly startCam: SchematicCamera;
    }
  | {
      readonly mode: 'moving';
      readonly startWorld: { readonly x: number; readonly y: number };
      readonly initialInstances: readonly SchematicInstance[];
    }
  | {
      readonly mode: 'wiring';
      readonly startWorld: { readonly x: number; readonly y: number };
    }
  | {
      readonly mode: 'marquee';
      readonly startRaw: { readonly x: number; readonly y: number };
    }
  | {
      readonly mode: 'zoombox';
      readonly startRaw: { readonly x: number; readonly y: number };
      readonly startCss: { readonly x: number; readonly y: number };
    };

export const IDLE_SCH_INTERACTION: SchInteraction = { mode: 'idle' };

const PREFIX_MAP: Readonly<Record<SymbolKind, string>> = {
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

export function commitOrthogonalWire(
  sheetName: string,
  a: { readonly x: number; readonly y: number },
  b: { readonly x: number; readonly y: number },
  executeCommand: (cmd: SchematicCommand) => void,
): void {
  if (a.x !== b.x && a.y !== b.y) {
    executeCommand(
      new AddWireCmd(sheetName, { id: nextSchId('w'), x1: a.x, y1: a.y, x2: b.x, y2: a.y }),
    );
    executeCommand(
      new AddWireCmd(sheetName, { id: nextSchId('w'), x1: b.x, y1: a.y, x2: b.x, y2: b.y }),
    );
  } else if (a.x !== b.x || a.y !== b.y) {
    executeCommand(
      new AddWireCmd(sheetName, { id: nextSchId('w'), x1: a.x, y1: a.y, x2: b.x, y2: b.y }),
    );
  }
}

export interface SchPointerDownInput {
  readonly button: number;
  readonly shiftKey: boolean;
  readonly altKey: boolean;
  readonly spaceDown: boolean;
  readonly pt: SampledSchPoint;
  readonly camera: SchematicCamera;
  readonly tool: SchematicTool;
  readonly placingKind: SymbolKind | null;
  readonly placingSubcktName: string | null;
  readonly sheet: SchematicSheet;
  readonly project: SchematicProject;
  readonly selectedIds: readonly string[];
  readonly wireStart: { readonly x: number; readonly y: number } | null;
  readonly setTool: (t: SchematicTool) => void;
  readonly setSelectedIds: (ids: readonly string[]) => void;
  readonly executeCommand: (cmd: SchematicCommand) => void;
}

export interface SchPointerDownOutcome {
  readonly interaction: SchInteraction;
  readonly capture: boolean;
  readonly isPanning: boolean;
  readonly nextWireStart?: { x: number; y: number } | null;
  readonly nextMarquee?: SchRect | null;
}

export function processSchPointerDown(input: SchPointerDownInput): SchPointerDownOutcome {
  const { button, shiftKey, altKey, spaceDown, pt, camera, tool, sheet } = input;

  if (button === 1 || (button === 0 && (altKey || spaceDown))) {
    return {
      capture: true,
      isPanning: true,
      interaction: {
        mode: 'panning',
        startCss: { x: pt.cssX, y: pt.cssY },
        startCam: camera,
      },
    };
  }
  if (button !== 0) return { interaction: IDLE_SCH_INTERACTION, capture: false, isPanning: false };

  if (tool === 'place' && input.placingKind) {
    input.executeCommand(
      new AddSchInstanceCmd(sheet.name, {
        id: nextSchId('si'),
        refDes: `${PREFIX_MAP[input.placingKind]}${sheet.instances.length + 1}`,
        kind: input.placingKind,
        x: pt.x,
        y: pt.y,
        rotation: 0,
        mirrorX: false,
        properties: defaultPropertiesForKind(input.placingKind),
        ...(input.placingSubcktName ? { subcktName: input.placingSubcktName } : {}),
      }),
    );
    input.setTool('select');
    return { interaction: IDLE_SCH_INTERACTION, capture: false, isPanning: false };
  }

  if (tool === 'label') {
    const name = window.prompt('Net label name:', 'NET1');
    if (name && name.trim()) {
      input.executeCommand(
        new AddSchLabelCmd(sheet.name, {
          id: nextSchId('sl'),
          x: pt.x,
          y: pt.y,
          name: name.trim(),
        }),
      );
    }
    return { interaction: IDLE_SCH_INTERACTION, capture: false, isPanning: false };
  }

  if (tool === 'wire') {
    if (!input.wireStart) {
      const start = { x: pt.x, y: pt.y };
      return {
        capture: true,
        isPanning: false,
        nextWireStart: start,
        interaction: { mode: 'wiring', startWorld: start },
      };
    }
    commitOrthogonalWire(sheet.name, input.wireStart, { x: pt.x, y: pt.y }, input.executeCommand);
    return {
      capture: false,
      isPanning: false,
      nextWireStart: null,
      interaction: IDLE_SCH_INTERACTION,
    };
  }

  const hit = hitTestSchematic(
    sheet,
    input.project.customSymbols,
    pt.rawX,
    pt.rawY,
    12,
    camera.zoom,
  );
  if (hit) {
    if (shiftKey) {
      const toggled = input.selectedIds.includes(hit.id)
        ? input.selectedIds.filter((id) => id !== hit.id)
        : [...input.selectedIds, hit.id];
      input.setSelectedIds(toggled);
      return { interaction: IDLE_SCH_INTERACTION, capture: false, isPanning: false };
    }
    const nextSel = input.selectedIds.includes(hit.id) ? input.selectedIds : [hit.id];
    if (nextSel !== input.selectedIds) input.setSelectedIds(nextSel);

    if (hit.kind === 'instance') {
      const initialInstances = sheet.instances.filter((i) => nextSel.includes(i.id));
      if (initialInstances.length > 0) {
        return {
          capture: true,
          isPanning: false,
          interaction: {
            mode: 'moving',
            startWorld: { x: pt.x, y: pt.y },
            initialInstances,
          },
        };
      }
    }
    return { interaction: IDLE_SCH_INTERACTION, capture: false, isPanning: false };
  }

  if (tool === 'zoombox') {
    return {
      capture: true,
      isPanning: false,
      nextMarquee: { x1: pt.rawX, y1: pt.rawY, x2: pt.rawX, y2: pt.rawY },
      interaction: {
        mode: 'zoombox',
        startRaw: { x: pt.rawX, y: pt.rawY },
        startCss: { x: pt.cssX, y: pt.cssY },
      },
    };
  }

  if (!shiftKey) input.setSelectedIds([]);
  return {
    capture: true,
    isPanning: false,
    nextMarquee: { x1: pt.rawX, y1: pt.rawY, x2: pt.rawX, y2: pt.rawY },
    interaction: { mode: 'marquee', startRaw: { x: pt.rawX, y: pt.rawY } },
  };
}

export function commitSchPointerUp(
  drag: SchInteraction,
  pt: SampledSchPoint,
  shiftKey: boolean,
  sheet: SchematicSheet,
  selectedIds: readonly string[],
  executeCommand: (cmd: SchematicCommand) => void,
  setSelectedIds: (ids: readonly string[]) => void,
): { clearWire?: boolean; zoomBox?: SchRect } {
  if (drag.mode === 'moving') {
    const dx = pt.x - drag.startWorld.x;
    const dy = pt.y - drag.startWorld.y;
    if (dx !== 0 || dy !== 0) {
      for (const inst of drag.initialInstances) {
        executeCommand(
          new UpdateSchInstanceCmd(sheet.name, { ...inst, x: inst.x + dx, y: inst.y + dy }),
        );
      }
    }
    return {};
  }
  if (drag.mode === 'wiring') {
    if (pt.x !== drag.startWorld.x || pt.y !== drag.startWorld.y) {
      commitOrthogonalWire(sheet.name, drag.startWorld, { x: pt.x, y: pt.y }, executeCommand);
      return { clearWire: true };
    }
    return {};
  }
  if (drag.mode === 'zoombox') {
    if (Math.hypot(pt.cssX - drag.startCss.x, pt.cssY - drag.startCss.y) >= 8) {
      return { zoomBox: normalizeSchRect(drag.startRaw.x, drag.startRaw.y, pt.rawX, pt.rawY) };
    }
    return {};
  }
  if (drag.mode === 'marquee') {
    const hits = selectSchematicByBox(sheet, {
      x1: drag.startRaw.x,
      y1: drag.startRaw.y,
      x2: pt.rawX,
      y2: pt.rawY,
    });
    setSelectedIds(shiftKey ? Array.from(new Set([...selectedIds, ...hits])) : hits);
  }
  return {};
}

export function applySchTransformOp(
  sheet: SchematicSheet,
  selectedIds: readonly string[],
  op: 'rotate' | 'mirror' | 'copy',
  executeCommand: (cmd: SchematicCommand) => void,
): void {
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
}

export interface SchMoveOutcome {
  readonly nextCam?: SchematicCamera;
  readonly movingPositions?: Record<string, { x: number; y: number }>;
  readonly marqueeRect?: SchRect;
}

export function computeSchPointerMove(drag: SchInteraction, pt: SampledSchPoint): SchMoveOutcome {
  if (drag.mode === 'panning') {
    return {
      nextCam: {
        panX: drag.startCam.panX + (pt.cssX - drag.startCss.x),
        panY: drag.startCam.panY + (pt.cssY - drag.startCss.y),
        zoom: drag.startCam.zoom,
      },
    };
  }
  if (drag.mode === 'moving') {
    const dx = pt.x - drag.startWorld.x;
    const dy = pt.y - drag.startWorld.y;
    const movingPositions: Record<string, { x: number; y: number }> = {};
    for (const inst of drag.initialInstances) {
      movingPositions[inst.id] = { x: inst.x + dx, y: inst.y + dy };
    }
    return { movingPositions };
  }
  if (drag.mode === 'marquee' || drag.mode === 'zoombox') {
    return { marqueeRect: { x1: drag.startRaw.x, y1: drag.startRaw.y, x2: pt.rawX, y2: pt.rawY } };
  }
  return {};
}

export function computeSchDragDelta(
  drag: SchInteraction,
  pt: SampledSchPoint,
  wireStart: { readonly x: number; readonly y: number } | null,
): { readonly x: number; readonly y: number } | null {
  if (wireStart) return { x: pt.x - wireStart.x, y: pt.y - wireStart.y };
  if (drag.mode === 'moving') {
    return { x: pt.x - drag.startWorld.x, y: pt.y - drag.startWorld.y };
  }
  if (drag.mode === 'marquee' || drag.mode === 'zoombox') {
    return { x: Math.round(pt.rawX - drag.startRaw.x), y: Math.round(pt.rawY - drag.startRaw.y) };
  }
  return null;
}
