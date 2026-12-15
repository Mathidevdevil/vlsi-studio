/**
 * Topological layered placement (Tarjan SCC + DFF Q feedback breaking)
 * and adaptive channel allocation for RTL schematics.
 * Zero DOM or React dependencies.
 */

import type { GateInstance, SynthPort, SynthesizedNetlist } from './types';

export const MIN_SCH_COL_PITCH = 260;
export const SCH_ROW_PITCH = 140;
export const SCH_TRACK_PITCH = 14;
export const SCH_RAIL_PITCH = 16;
export const SCH_START_X = 80;
export const SCH_START_Y = 140;

export const SCH_OUTPUT_PINS = new Set(['Y', 'Q']);

export interface PlacedGateMeta {
  readonly gateIdx: number;
  readonly gate: GateInstance;
  readonly col: number;
  row: number;
  y: number;
}

export interface PlacementPlan {
  readonly inputs: readonly SynthPort[];
  readonly sortedOutputs: readonly SynthPort[];
  readonly gatesByCol: ReadonlyMap<number, readonly PlacedGateMeta[]>;
  readonly maxGateCol: number;
  readonly outCol: number;
  readonly colX: readonly number[];
  readonly channelStartX: readonly number[];
  readonly netOutTrack: ReadonlyMap<string, number>;
  readonly netInTrack: ReadonlyMap<string, number>;
  readonly maxGridRows: number;
}

export function normalizeRtlNet(net: string): string {
  if (net === '0') return 'VSS';
  if (net === '1') return 'VDD';
  return net;
}

export function isPowerRtlNet(net: string): boolean {
  return net === 'VDD' || net === 'VSS';
}

function ceilTo20(v: number): number {
  return Math.ceil(v / 20) * 20;
}

/** Tarjan SCC followed by topological depth with cycles broken at DFF output (Q) pins. */
export function assignGateColumns(netlist: SynthesizedNetlist): number[] {
  const n = netlist.gates.length;
  if (n === 0) return [];

  const driverOfNet = new Map<string, number>();
  netlist.gates.forEach((g, idx) => {
    const outNet = normalizeRtlNet(g.pins.Y ?? g.pins.Q ?? '');
    if (outNet && !isPowerRtlNet(outNet)) driverOfNet.set(outNet, idx);
  });

  const deps: number[][] = Array.from({ length: n }, () => []);
  const adj: number[][] = Array.from({ length: n }, () => []);
  netlist.gates.forEach((g, v) => {
    for (const [pinName, rawNet] of Object.entries(g.pins)) {
      if (SCH_OUTPUT_PINS.has(pinName)) continue;
      const u = driverOfNet.get(normalizeRtlNet(rawNet));
      if (u !== undefined && u !== v) {
        deps[v]?.push(u);
        adj[u]?.push(v);
      }
    }
  });

  let indexSeq = 0;
  const indices = new Int32Array(n).fill(-1);
  const lowlink = new Int32Array(n).fill(-1);
  const onStack = new Uint8Array(n);
  const sccId = new Int32Array(n).fill(-1);
  const stack: number[] = [];
  let nextScc = 0;

  const strongConnect = (v: number): void => {
    indices[v] = indexSeq;
    lowlink[v] = indexSeq;
    indexSeq++;
    stack.push(v);
    onStack[v] = 1;

    for (const w of adj[v] ?? []) {
      if (indices[w] === -1) {
        strongConnect(w);
        lowlink[v] = Math.min(lowlink[v] ?? 0, lowlink[w] ?? 0);
      } else if (onStack[w] === 1) {
        lowlink[v] = Math.min(lowlink[v] ?? 0, indices[w] ?? 0);
      }
    }

    if (lowlink[v] === indices[v]) {
      const id = nextScc++;
      while (stack.length > 0) {
        const w = stack.pop();
        if (w === undefined) break;
        onStack[w] = 0;
        sccId[w] = id;
        if (w === v) break;
      }
    }
  };

  for (let i = 0; i < n; i++) {
    if (indices[i] === -1) strongConnect(i);
  }

  const memo = new Int32Array(n).fill(0);
  const visiting = new Uint8Array(n);
  const computeLevel = (v: number): number => {
    const cached = memo[v] ?? 0;
    if (cached > 0) return cached;
    visiting[v] = 1;
    let maxParent = 0;
    for (const u of deps[v] ?? []) {
      const driverIsDff = netlist.gates[u]?.type === 'DFF';
      if (driverIsDff && sccId[u] === sccId[v]) continue;
      if (visiting[u] === 1) continue;
      maxParent = Math.max(maxParent, computeLevel(u));
    }
    visiting[v] = 0;
    const lvl = 1 + maxParent;
    memo[v] = lvl;
    return lvl;
  };

  return netlist.gates.map((_, idx) => computeLevel(idx));
}

export function buildPlacementPlan(netlist: SynthesizedNetlist): PlacementPlan {
  const inputs = netlist.ports.filter((p) => p.direction === 'input');
  const outputs = netlist.ports.filter((p) => p.direction === 'output');

  const levels = assignGateColumns(netlist);
  const maxGateCol = levels.reduce((m, c) => Math.max(m, c), 0);
  const outCol = maxGateCol + 1;

  const netInitialY = new Map<string, number>();
  inputs.forEach((p, idx) => {
    netInitialY.set(normalizeRtlNet(p.net), SCH_START_Y + idx * SCH_ROW_PITCH);
  });

  const gatesByCol = new Map<number, PlacedGateMeta[]>();
  netlist.gates.forEach((gate, gateIdx) => {
    const col = levels[gateIdx] ?? 1;
    const list = gatesByCol.get(col) ?? [];
    list.push({ gateIdx, gate, col, row: 0, y: SCH_START_Y });
    gatesByCol.set(col, list);
  });

  for (let c = 1; c <= maxGateCol; c++) {
    const colList = gatesByCol.get(c) ?? [];
    colList.sort((a, b) => {
      const avgY = (g: GateInstance): number => {
        const ys = Object.entries(g.pins)
          .filter(([k]) => !SCH_OUTPUT_PINS.has(k))
          .map(([, n]) => netInitialY.get(normalizeRtlNet(n)))
          .filter((v): v is number => v !== undefined);
        return ys.length > 0 ? ys.reduce((s, v) => s + v, 0) / ys.length : SCH_START_Y;
      };
      const dy = avgY(a.gate) - avgY(b.gate);
      return dy !== 0 ? dy : a.gateIdx - b.gateIdx;
    });
    colList.forEach((meta, r) => {
      meta.row = r;
      meta.y = SCH_START_Y + r * SCH_ROW_PITCH;
      const outNet = normalizeRtlNet(meta.gate.pins.Y ?? meta.gate.pins.Q ?? '');
      if (outNet && !isPowerRtlNet(outNet)) netInitialY.set(outNet, meta.y);
    });
  }

  const sortedOutputs = [...outputs].sort((a, b) => {
    const ya = netInitialY.get(normalizeRtlNet(a.net)) ?? SCH_START_Y;
    const yb = netInitialY.get(normalizeRtlNet(b.net)) ?? SCH_START_Y;
    return ya - yb;
  });

  const driverColByNet = new Map<string, number>();
  for (const p of inputs) driverColByNet.set(normalizeRtlNet(p.net), 0);
  for (let c = 1; c <= maxGateCol; c++) {
    for (const meta of gatesByCol.get(c) ?? []) {
      const outNet = normalizeRtlNet(meta.gate.pins.Y ?? meta.gate.pins.Q ?? '');
      if (outNet && !isPowerRtlNet(outNet)) driverColByNet.set(outNet, meta.col);
    }
  }

  const loadColsByNet = new Map<string, Set<number>>();
  const recordLoadCol = (rawNet: string, loadCol: number) => {
    const net = normalizeRtlNet(rawNet);
    if (!net || isPowerRtlNet(net)) return;
    const set = loadColsByNet.get(net) ?? new Set<number>();
    set.add(loadCol);
    loadColsByNet.set(net, set);
  };
  for (let c = 1; c <= maxGateCol; c++) {
    for (const meta of gatesByCol.get(c) ?? []) {
      for (const [pinName, rawNet] of Object.entries(meta.gate.pins)) {
        if (!SCH_OUTPUT_PINS.has(pinName)) recordLoadCol(rawNet, meta.col);
      }
    }
  }
  for (const po of sortedOutputs) recordLoadCol(po.net, outCol);

  const trackCursorByChannel = new Int32Array(outCol);
  const netOutTrack = new Map<string, number>();
  const netInTrack = new Map<string, number>();

  // Pass 1 (Left sub-channel): reserve driver exit tracks txOut so all txOut < txIn
  for (const [net] of loadColsByNet.entries()) {
    const dCol = driverColByNet.get(net);
    if (dCol === undefined || dCol >= outCol) continue;
    const tIdx = trackCursorByChannel[dCol] ?? 0;
    trackCursorByChannel[dCol] = tIdx + 1;
    netOutTrack.set(net, tIdx);
  }

  // Pass 2 (Right sub-channel): reserve entry tracks txIn after all txOut (multi-hop, feedback, and dy=0 collision bypass)
  for (const [net, loadCols] of loadColsByNet.entries()) {
    const dCol = driverColByNet.get(net);
    if (dCol === undefined) continue;
    for (const lCol of loadCols) {
      if (lCol <= 0) continue;
      const mayCollideAtDy0 =
        lCol === outCol || (gatesByCol.get(lCol)?.some((m) => m.gate.type === 'INV') ?? false);
      if (lCol === dCol + 1 && !mayCollideAtDy0) continue;
      const entryCh = lCol - 1;
      const inIdx = trackCursorByChannel[entryCh] ?? 0;
      trackCursorByChannel[entryCh] = inIdx + 1;
      netInTrack.set(`${net}@${entryCh}`, inIdx);
    }
  }

  const colX: number[] = [SCH_START_X];
  const channelStartX: number[] = [];
  for (let c = 0; c < outCol; c++) {
    const curX = colX[c] ?? SCH_START_X;
    channelStartX.push(curX + 80);
    const nTracks = trackCursorByChannel[c] ?? 0;
    const chSpan = Math.max(0, nTracks - 1) * SCH_TRACK_PITCH;
    const pitch = Math.max(MIN_SCH_COL_PITCH, ceilTo20(80 + chSpan + 80));
    colX.push(curX + pitch);
  }

  let maxGridRows = Math.max(inputs.length, sortedOutputs.length, 1);
  for (let c = 1; c <= maxGateCol; c++) {
    maxGridRows = Math.max(maxGridRows, (gatesByCol.get(c) ?? []).length);
  }

  return {
    inputs,
    sortedOutputs,
    gatesByCol,
    maxGateCol,
    outCol,
    colX,
    channelStartX,
    netOutTrack,
    netInTrack,
    maxGridRows,
  };
}
