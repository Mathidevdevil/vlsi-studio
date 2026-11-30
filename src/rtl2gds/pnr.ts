/**
 * Browser-based Place (Tier 1 RTL-to-GDS):
 * - Row-based floorplan + Simulated Annealing placement with strict row legalization (no overlaps)
 * Zero DOM or React dependencies.
 */

import { makeRect, type Cell } from '../core';
import { CELL_GAP, CELL_HEIGHT, ROW_PITCH, getStdCellCatalog } from './stdcellCatalog';
import type { PlacedGate, StdCellType, SynthesizedNetlist } from './types';

export { buildDffCell } from './stdcellCatalog';
export { runPlaceAndRoute } from './router';

function computeTotalHpwl(gates: readonly PlacedGate[]): number {
  const netBounds = new Map<
    string,
    { x1: number; y1: number; x2: number; y2: number; cnt: number }
  >();
  for (const g of gates) {
    const cx = g.x + Math.round(g.width / 2);
    const cy = g.y + Math.round(g.height / 2);
    for (const net of Object.values(g.pins)) {
      if (net === 'VDD' || net === 'VSS') continue;
      const cur = netBounds.get(net);
      if (!cur) netBounds.set(net, { x1: cx, y1: cy, x2: cx, y2: cy, cnt: 1 });
      else {
        cur.x1 = Math.min(cur.x1, cx);
        cur.y1 = Math.min(cur.y1, cy);
        cur.x2 = Math.max(cur.x2, cx);
        cur.y2 = Math.max(cur.y2, cy);
        cur.cnt++;
      }
    }
  }
  let hpwl = 0;
  for (const b of netBounds.values()) {
    if (b.cnt >= 2) hpwl += b.x2 - b.x1 + (b.y2 - b.y1);
  }
  return hpwl;
}

function legalizeRows(
  assignments: Array<{ gateIdx: number; row: number; order: number }>,
  netlist: SynthesizedNetlist,
  catalog: Record<StdCellType, { cell: Cell; width: number }>,
  numRows: number,
): PlacedGate[] {
  const rows: Array<Array<{ gateIdx: number; order: number }>> = Array.from(
    { length: numRows },
    () => [],
  );
  for (const a of assignments) {
    rows[a.row]?.push({ gateIdx: a.gateIdx, order: a.order });
  }
  const placed: PlacedGate[] = [];
  rows.forEach((rowList, rowIdx) => {
    rowList.sort((a, b) => a.order - b.order);
    let cursorX = 1200;
    const rowY = rowIdx * ROW_PITCH;
    for (const item of rowList) {
      const gate = netlist.gates[item.gateIdx];
      if (!gate) continue;
      const width = catalog[gate.type].width;
      const gx = Math.ceil(cursorX / 10) * 10;
      placed.push({
        id: gate.id,
        type: gate.type,
        row: rowIdx,
        x: gx,
        y: rowY,
        width,
        height: CELL_HEIGHT,
        bbox: makeRect(gx, rowY, gx + width, rowY + CELL_HEIGHT),
        pins: gate.pins,
      });
      cursorX = gx + width + CELL_GAP;
    }
  });
  return placed;
}

/** Deterministic Simulated Annealing row placement with zero-overlap legalization. */
export function runPlacement(netlist: SynthesizedNetlist): {
  placed: PlacedGate[];
  hpwl: number;
  numRows: number;
} {
  const catalog = getStdCellCatalog();
  const n = netlist.gates.length;
  if (n === 0) return { placed: [], hpwl: 0, numRows: 1 };

  const numRows = Math.max(1, Math.ceil(Math.sqrt(n)));
  let assignments = netlist.gates.map((_, idx) => ({
    gateIdx: idx,
    row: idx % numRows,
    order: Math.floor(idx / numRows),
  }));
  let bestPlaced = legalizeRows(assignments, netlist, catalog, numRows);
  let bestHpwl = computeTotalHpwl(bestPlaced);

  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let step = 0; step < Math.min(300, n * 40); step++) {
    const temp = 2000 * (1 - step / 300);
    const i = Math.floor(rand() * n);
    const j = Math.floor(rand() * n);
    if (i === j) continue;
    const cand = assignments.map((a) => ({ ...a }));
    const ai = cand[i];
    const aj = cand[j];
    if (!ai || !aj) continue;
    const tmpRow = ai.row;
    const tmpOrd = ai.order;
    ai.row = aj.row;
    ai.order = aj.order;
    aj.row = tmpRow;
    aj.order = tmpOrd;

    const candPlaced = legalizeRows(cand, netlist, catalog, numRows);
    const candHpwl = computeTotalHpwl(candPlaced);
    const delta = candHpwl - bestHpwl;
    if (delta <= 0 || rand() < Math.exp(-delta / Math.max(1, temp))) {
      assignments = cand;
      if (candHpwl <= bestHpwl) {
        bestPlaced = candPlaced;
        bestHpwl = candHpwl;
      }
    }
  }

  return { placed: bestPlaced, hpwl: bestHpwl, numRows };
}
