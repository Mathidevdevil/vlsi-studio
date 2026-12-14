import {
  AddShapeCommand,
  RemoveShapesCommand,
  makeRect,
  rectContainsPoint,
  type LayerId,
  type Point,
} from '../core';
import { extractCellNetlist } from '../extract';
import { useDesignStore } from '../store/designStore';
import { useToastStore } from '../ui/toastStore';
import { nextLayoutId } from './actions';
import { useLayoutStore } from './layoutStore';
import { hitTestCell } from './operations';
import { hitToleranceDbu } from './viewport';

function resolveViaStack(activeLayer: LayerId): {
  via: LayerId;
  lower: LayerId;
  upper: LayerId;
} {
  if (activeLayer === 'metal2' || activeLayer === 'via1') {
    return { via: 'via1', lower: 'metal1', upper: 'metal2' };
  }
  if (activeLayer === 'metal3' || activeLayer === 'via2') {
    return { via: 'via2', lower: 'metal2', upper: 'metal3' };
  }
  if (activeLayer === 'metal4' || activeLayer === 'via3') {
    return { via: 'via3', lower: 'metal3', upper: 'metal4' };
  }
  if (activeLayer === 'metal5' || activeLayer === 'via4') {
    return { via: 'via4', lower: 'metal4', upper: 'metal5' };
  }
  if (activeLayer === 'metal6' || activeLayer === 'via5') {
    return { via: 'via5', lower: 'metal5', upper: 'metal6' };
  }
  const lower: LayerId =
    activeLayer === 'pdiff' ? 'pdiff' : activeLayer === 'poly' ? 'poly' : 'ndiff';
  return { via: 'contact', lower, upper: 'metal1' };
}

/** Places a PDK-sized contact/via cut wrapped in min-enclosure landing pads on both layers. */
export function placeViaAtPoint(pos: Point): void {
  const ds = useDesignStore.getState();
  const ls = useLayoutStore.getState();
  const curCell = ds.library.cells[ds.activeCellName];
  if (!curCell) return;

  const { via, lower, upper } = resolveViaStack(ls.activeLayer);
  const lam = ds.tech.lambdaNm;
  const cutHalf = lam;
  const padHalf = lam * 2;

  ds.beginTransaction(`Place ${via}`);
  if (ds.tech.layers[lower].visible) {
    ds.executeCommand(
      new AddShapeCommand(curCell.name, {
        id: nextLayoutId('vpad'),
        kind: 'rect',
        layer: lower,
        rect: makeRect(pos.x - padHalf, pos.y - padHalf, pos.x + padHalf, pos.y + padHalf),
      }),
    );
  }
  ds.executeCommand(
    new AddShapeCommand(curCell.name, {
      id: nextLayoutId('via'),
      kind: 'rect',
      layer: via,
      rect: makeRect(pos.x - cutHalf, pos.y - cutHalf, pos.x + cutHalf, pos.y + cutHalf),
    }),
  );
  if (ds.tech.layers[upper].visible) {
    ds.executeCommand(
      new AddShapeCommand(curCell.name, {
        id: nextLayoutId('vpad'),
        kind: 'rect',
        layer: upper,
        rect: makeRect(pos.x - padHalf, pos.y - padHalf, pos.x + padHalf, pos.y + padHalf),
      }),
    );
  }
  ds.commitTransaction();
}

/** Erases topmost visible & unlocked shape under cursor. */
export function eraseAtPoint(rawWorld: Point): void {
  const ds = useDesignStore.getState();
  const ls = useLayoutStore.getState();
  const curCell = ds.library.cells[ds.activeCellName];
  if (!curCell) return;
  const tol = hitToleranceDbu(6, ls.viewport.scale, 12);
  const hit = hitTestCell(curCell, ds.library, ds.tech, rawWorld, tol);
  if (hit && hit.kind === 'shape') {
    ds.executeCommand(new RemoveShapesCommand(curCell.name, [hit.id]));
  }
}

/** Slices a hit rectangle vertically (or horizontally with Shift) along the snapped cursor. */
export function cutShapeAtPoint(rawWorld: Point, snapped: Point, horizontal: boolean): void {
  const ds = useDesignStore.getState();
  const ls = useLayoutStore.getState();
  const curCell = ds.library.cells[ds.activeCellName];
  if (!curCell) return;
  const tol = hitToleranceDbu(6, ls.viewport.scale, 12);
  const hit = hitTestCell(curCell, ds.library, ds.tech, rawWorld, tol);
  if (!hit || hit.kind !== 'shape') return;
  const shape = curCell.shapes.find((s) => s.id === hit.id);
  if (!shape || shape.kind !== 'rect') return;

  const r = shape.rect;
  let pieces: Array<ReturnType<typeof makeRect>> = [];
  if (!horizontal && snapped.x > r.x1 && snapped.x < r.x2) {
    pieces = [makeRect(r.x1, r.y1, snapped.x, r.y2), makeRect(snapped.x, r.y1, r.x2, r.y2)];
  } else if (snapped.y > r.y1 && snapped.y < r.y2) {
    pieces = [makeRect(r.x1, r.y1, r.x2, snapped.y), makeRect(r.x1, snapped.y, r.x2, r.y2)];
  }
  if (pieces.length !== 2) return;

  ds.beginTransaction('Cut shape');
  ds.executeCommand(new RemoveShapesCommand(curCell.name, [shape.id]));
  for (const p of pieces) {
    ds.executeCommand(
      new AddShapeCommand(curCell.name, {
        id: nextLayoutId('cut'),
        kind: 'rect',
        layer: shape.layer,
        rect: p,
        ...(shape.netName ? { netName: shape.netName } : {}),
      }),
    );
  }
  ds.commitTransaction();
}

/** Extracts connectivity and highlights every shape belonging to the probed net. */
export function probeNetAtPoint(rawWorld: Point): void {
  const ds = useDesignStore.getState();
  const ls = useLayoutStore.getState();
  const toast = useToastStore.getState().pushToast;
  const curCell = ds.library.cells[ds.activeCellName];
  if (!curCell) return;

  const extracted = extractCellNetlist(ds.library, curCell.name, ds.tech, false);
  const tol = hitToleranceDbu(6, ls.viewport.scale, 20);
  const probeBox = {
    x1: rawWorld.x - tol,
    y1: rawWorld.y - tol,
    x2: rawWorld.x + tol,
    y2: rawWorld.y + tol,
  };

  for (const net of extracted.nets) {
    const matched = net.shapes.some(
      (s) =>
        s.rect.x1 <= probeBox.x2 &&
        s.rect.x2 >= probeBox.x1 &&
        s.rect.y1 <= probeBox.y2 &&
        s.rect.y2 >= probeBox.y1 &&
        (rectContainsPoint(s.rect, rawWorld) || tol > 0),
    );
    if (matched) {
      ls.setHighlightedNet(
        net.name,
        net.shapes.map((s) => s.rect),
      );
      toast(`Probed net "${net.name}" (${net.shapes.length} shapes)`, 'info');
      return;
    }
  }
  ls.setHighlightedNet(null, []);
  toast('No conductive net under cursor', 'info');
}
