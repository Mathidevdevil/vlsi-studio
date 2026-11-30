/**
 * Command-backed layout editing actions shared across toolbar, panels, and shortcuts.
 */

import {
  AddInstanceCommand,
  AddShapeCommand,
  CreateCellCommand,
  IDENTITY_TRANSFORM,
  RemoveInstancesCommand,
  RemoveShapesCommand,
  UpdateShapeCommand,
  boundingBoxOfRects,
  createEmptyCell,
  makeTransform,
  shapeBoundingBox,
  transformShape,
  type Instance,
  type Shape,
} from '../core';
import { useDesignStore } from '../store/designStore';
import { useLayoutStore } from './layoutStore';
import {
  alignShapes,
  distributeShapes,
  mergeSameLayerShapes,
  splitShapeIntoRects,
  transformShapesAroundCenter,
  type AlignMode,
  type DistributeMode,
  type SelectionItem,
} from './operations';

let idSeq = 0;
export function nextLayoutId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${++idSeq}`;
}

export function getSelectedShapesAndInstances(): {
  cellName: string;
  shapes: Shape[];
  instances: Instance[];
} | null {
  const { library, activeCellName } = useDesignStore.getState();
  const cell = library.cells[activeCellName];
  if (!cell) return null;
  const { selectedItems } = useLayoutStore.getState();
  const shapeIds = new Set(selectedItems.filter((i) => i.kind === 'shape').map((i) => i.id));
  const instIds = new Set(selectedItems.filter((i) => i.kind === 'instance').map((i) => i.id));
  return {
    cellName: activeCellName,
    shapes: cell.shapes.filter((s) => shapeIds.has(s.id)),
    instances: cell.instances.filter((i) => instIds.has(i.id)),
  };
}

export function deleteSelection(): void {
  const sel = getSelectedShapesAndInstances();
  if (!sel || (sel.shapes.length === 0 && sel.instances.length === 0)) return;
  const store = useDesignStore.getState();
  store.beginTransaction('Delete selection');
  if (sel.shapes.length > 0) {
    store.executeCommand(
      new RemoveShapesCommand(
        sel.cellName,
        sel.shapes.map((s) => s.id),
      ),
    );
  }
  if (sel.instances.length > 0) {
    store.executeCommand(
      new RemoveInstancesCommand(
        sel.cellName,
        sel.instances.map((i) => i.id),
      ),
    );
  }
  store.commitTransaction();
  useLayoutStore.getState().clearSelection();
}

export function copySelection(): void {
  const sel = getSelectedShapesAndInstances();
  if (!sel || (sel.shapes.length === 0 && sel.instances.length === 0)) return;
  useLayoutStore.getState().setClipboard({ shapes: sel.shapes, instances: sel.instances });
}

export function cutSelection(): void {
  copySelection();
  deleteSelection();
}

export function pasteClipboard(offsetX = 180, offsetY = 180): void {
  const clip = useLayoutStore.getState().clipboard;
  if (!clip) return;
  const { activeCellName } = useDesignStore.getState();
  const store = useDesignStore.getState();
  const t = makeTransform(offsetX, offsetY, 0, false);
  const newSel: SelectionItem[] = [];

  store.beginTransaction('Paste');
  for (const s of clip.shapes) {
    const id = nextLayoutId('shp');
    const moved = { ...transformShape(s, t), id };
    store.executeCommand(new AddShapeCommand(activeCellName, moved));
    newSel.push({ kind: 'shape', id });
  }
  for (const inst of clip.instances) {
    const id = nextLayoutId('inst');
    const nextInst: Instance = {
      ...inst,
      id,
      transform: {
        ...inst.transform,
        dx: inst.transform.dx + offsetX,
        dy: inst.transform.dy + offsetY,
      },
    };
    store.executeCommand(new AddInstanceCommand(activeCellName, nextInst));
    newSel.push({ kind: 'instance', id });
  }
  store.commitTransaction();
  useLayoutStore.getState().setSelectedItems(newSel);
}

export function duplicateSelection(): void {
  copySelection();
  pasteClipboard(180, 180);
}

export function moveSelectionBy(dx: number, dy: number): void {
  const sel = getSelectedShapesAndInstances();
  if (!sel || sel.shapes.length === 0) return;
  const store = useDesignStore.getState();
  const t = makeTransform(Math.round(dx), Math.round(dy), 0, false);
  store.beginTransaction('Move selection');
  for (const s of sel.shapes) {
    store.executeCommand(new UpdateShapeCommand(sel.cellName, s.id, transformShape(s, t), 'Move'));
  }
  store.commitTransaction();
}

export function rotateSelection90(): void {
  const sel = getSelectedShapesAndInstances();
  if (!sel || sel.shapes.length === 0) return;
  const rotated = transformShapesAroundCenter(sel.shapes, 90, false);
  const store = useDesignStore.getState();
  store.beginTransaction('Rotate 90°');
  rotated.forEach((next, idx) => {
    const orig = sel.shapes[idx];
    if (orig)
      store.executeCommand(new UpdateShapeCommand(sel.cellName, orig.id, next, 'Rotate 90°'));
  });
  store.commitTransaction();
}

export function flipSelection(axis: 'x' | 'y'): void {
  const sel = getSelectedShapesAndInstances();
  if (!sel || sel.shapes.length === 0) return;
  const flipped = transformShapesAroundCenter(sel.shapes, axis === 'y' ? 180 : 0, true);
  const store = useDesignStore.getState();
  store.beginTransaction(`Flip ${axis.toUpperCase()}`);
  flipped.forEach((next, idx) => {
    const orig = sel.shapes[idx];
    if (orig) store.executeCommand(new UpdateShapeCommand(sel.cellName, orig.id, next, 'Flip'));
  });
  store.commitTransaction();
}

export function mergeSelectedSameLayer(): void {
  const sel = getSelectedShapesAndInstances();
  if (!sel || sel.shapes.length < 2) return;
  const byLayer = new Map<Shape['layer'], Shape[]>();
  for (const s of sel.shapes) {
    const list = byLayer.get(s.layer) ?? [];
    list.push(s);
    byLayer.set(s.layer, list);
  }
  const store = useDesignStore.getState();
  const nextSelection: SelectionItem[] = [];
  store.beginTransaction('Merge shapes');
  for (const group of byLayer.values()) {
    if (group.length < 2) {
      if (group[0]) nextSelection.push({ kind: 'shape', id: group[0].id });
      continue;
    }
    const merged = mergeSameLayerShapes(group, () => nextLayoutId('mrg'));
    store.executeCommand(
      new RemoveShapesCommand(
        sel.cellName,
        group.map((g) => g.id),
      ),
    );
    for (const m of merged) {
      store.executeCommand(new AddShapeCommand(sel.cellName, m));
      nextSelection.push({ kind: 'shape', id: m.id });
    }
  }
  store.commitTransaction();
  useLayoutStore.getState().setSelectedItems(nextSelection);
}

export function splitSelectedPolygons(): void {
  const sel = getSelectedShapesAndInstances();
  if (!sel) return;
  const polys = sel.shapes.filter((s) => s.kind === 'polygon');
  if (polys.length === 0) return;
  const store = useDesignStore.getState();
  const nextSelection: SelectionItem[] = [];
  store.beginTransaction('Split polygons');
  for (const poly of polys) {
    const rects = splitShapeIntoRects(poly, () => nextLayoutId('spl'));
    store.executeCommand(new RemoveShapesCommand(sel.cellName, [poly.id]));
    for (const r of rects) {
      store.executeCommand(new AddShapeCommand(sel.cellName, r));
      nextSelection.push({ kind: 'shape', id: r.id });
    }
  }
  store.commitTransaction();
  useLayoutStore.getState().setSelectedItems(nextSelection);
}

export function alignSelection(mode: AlignMode): void {
  const sel = getSelectedShapesAndInstances();
  if (!sel || sel.shapes.length < 2) return;
  const aligned = alignShapes(sel.shapes, mode);
  const store = useDesignStore.getState();
  store.beginTransaction(`Align ${mode}`);
  aligned.forEach((next, idx) => {
    const orig = sel.shapes[idx];
    if (orig) store.executeCommand(new UpdateShapeCommand(sel.cellName, orig.id, next, 'Align'));
  });
  store.commitTransaction();
}

export function distributeSelection(mode: DistributeMode): void {
  const sel = getSelectedShapesAndInstances();
  if (!sel || sel.shapes.length < 3) return;
  const distributed = distributeShapes(sel.shapes, mode);
  const store = useDesignStore.getState();
  store.beginTransaction(`Distribute ${mode}`);
  distributed.forEach((next, idx) => {
    const orig = sel.shapes[idx];
    if (orig)
      store.executeCommand(new UpdateShapeCommand(sel.cellName, orig.id, next, 'Distribute'));
  });
  store.commitTransaction();
}

export function arrayDuplicateSelection(
  rows: number,
  cols: number,
  rowPitchDbu: number,
  colPitchDbu: number,
): void {
  const sel = getSelectedShapesAndInstances();
  if (!sel || sel.shapes.length === 0) return;
  const store = useDesignStore.getState();
  const newSel: SelectionItem[] = [];
  store.beginTransaction(`Array duplicate ${rows}x${cols}`);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (r === 0 && c === 0) continue;
      const t = makeTransform(c * colPitchDbu, r * rowPitchDbu, 0, false);
      for (const s of sel.shapes) {
        const id = nextLayoutId('arr');
        store.executeCommand(new AddShapeCommand(sel.cellName, { ...transformShape(s, t), id }));
        newSel.push({ kind: 'shape', id });
      }
    }
  }
  store.commitTransaction();
  if (newSel.length > 0) useLayoutStore.getState().setSelectedItems(newSel);
}

export function createSubcellFromSelection(newCellName: string): void {
  const sel = getSelectedShapesAndInstances();
  if (!sel || sel.shapes.length === 0) return;
  const trimmed = newCellName.trim();
  if (!trimmed) return;
  const store = useDesignStore.getState();
  if (store.library.cells[trimmed]) {
    throw new Error(`Cell "${trimmed}" already exists`);
  }
  const bbox = boundingBoxOfRects(sel.shapes.map(shapeBoundingBox));
  if (!bbox) return;
  const shiftBack = makeTransform(-bbox.x1, -bbox.y1, 0, false);
  const subcell = {
    ...createEmptyCell(trimmed),
    shapes: sel.shapes.map((s) => transformShape(s, shiftBack)),
  };

  store.beginTransaction(`Create subcell ${trimmed}`);
  store.executeCommand(new CreateCellCommand(subcell));
  store.executeCommand(
    new RemoveShapesCommand(
      sel.cellName,
      sel.shapes.map((s) => s.id),
    ),
  );
  const instId = nextLayoutId('u');
  store.executeCommand(
    new AddInstanceCommand(sel.cellName, {
      id: instId,
      cellName: trimmed,
      transform: makeTransform(bbox.x1, bbox.y1, IDENTITY_TRANSFORM.rotation, false),
    }),
  );
  store.commitTransaction();
  useLayoutStore.getState().setSelectedItems([{ kind: 'instance', id: instId }]);
}
