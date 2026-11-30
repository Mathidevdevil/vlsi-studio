/**
 * Built-in SPICE Engine implementing SpiceEngineAdapter:
 * .op, .dc, adaptive trapezoidal .tran, .ac, .noise, and .meas evaluation.
 * Zero DOM or React dependencies.
 */

import { parseSpiceNetlist } from './parser';
import { runAcOrNoiseAnalysis } from './acNoise';
import { buildCircuitSystem, nodeIdx, solveNewtonRaphson, type CircuitSystem } from './stamps';
import type {
  AnalysisCmd,
  MeasCmd,
  MeasResult,
  ParsedCircuit,
  SimulationOptions,
  SimulationResult,
  SpiceEngineAdapter,
  SpiceProgressCallback,
  TraceSeries,
} from './types';

function extractNodeRecord(sys: CircuitSystem, sol: Float64Array): Record<string, number> {
  const out: Record<string, number> = {};
  sys.nodeNames.forEach((name, idx) => {
    out[name] = sol[idx] ?? 0;
  });
  return out;
}

function extractBranchRecord(sys: CircuitSystem, sol: Float64Array): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [name, idx] of sys.branchIndex.entries()) {
    out[name] = sol[idx] ?? 0;
  }
  return out;
}

function evaluateMeasurements(
  measCmds: readonly MeasCmd[],
  xValues: readonly number[],
  traces: readonly TraceSeries[],
): MeasResult[] {
  const traceMap = new Map<string, readonly number[]>();
  for (const tr of traces) {
    traceMap.set(tr.name.toUpperCase(), tr.values);
  }

  return measCmds.map((m) => {
    const expr = m.expression.trim();
    const up = expr.toUpperCase();

    const extractVec = (token: string): readonly number[] | null => {
      const clean = token.trim().toUpperCase();
      return traceMap.get(clean) ?? null;
    };

    const aggMatch = up.match(/^(MIN|MAX|AVG|PP)\s+([^\s]+)/);
    if (aggMatch && aggMatch[1] && aggMatch[2]) {
      const vec = extractVec(aggMatch[2]);
      if (!vec || vec.length === 0) {
        return { name: m.name, value: null, detail: `Signal ${aggMatch[2]} not found` };
      }
      const minV = Math.min(...vec);
      const maxV = Math.max(...vec);
      const avgV = vec.reduce((a, b) => a + b, 0) / vec.length;
      const val =
        aggMatch[1] === 'MIN'
          ? minV
          : aggMatch[1] === 'MAX'
            ? maxV
            : aggMatch[1] === 'PP'
              ? maxV - minV
              : avgV;
      return { name: m.name, value: val, detail: `${aggMatch[1]}(${aggMatch[2]})` };
    }

    // TRIG ... VAL=... TARG ... VAL=...
    const trigMatch = expr.match(
      /TRIG\s+([^\s]+)\s+VAL=([^\s]+)(?:\s+(RISE|FALL|CROSS)=\d+)?\s+TARG\s+([^\s]+)\s+VAL=([^\s]+)/i,
    );
    if (trigMatch && trigMatch[1] && trigMatch[2] && trigMatch[4] && trigMatch[5]) {
      const v1 = extractVec(trigMatch[1]);
      const v2 = extractVec(trigMatch[4]);
      const th1 = Number(trigMatch[2]);
      const th2 = Number(trigMatch[5]);
      if (v1 && v2) {
        const findCross = (vec: readonly number[], th: number): number | null => {
          for (let i = 1; i < vec.length; i++) {
            const a = vec[i - 1] ?? 0;
            const b = vec[i] ?? 0;
            if ((a <= th && b >= th) || (a >= th && b <= th)) {
              const t0 = xValues[i - 1] ?? 0;
              const t1 = xValues[i] ?? t0;
              const frac = b === a ? 0 : (th - a) / (b - a);
              return t0 + frac * (t1 - t0);
            }
          }
          return null;
        };
        const tTrig = findCross(v1, th1);
        const tTarg = findCross(v2, th2);
        if (tTrig !== null && tTarg !== null) {
          return { name: m.name, value: tTarg - tTrig, detail: 'TRIG/TARG delay' };
        }
      }
    }

    return { name: m.name, value: null, detail: `Could not evaluate "${expr}"` };
  });
}

function runDcSweep(
  circuit: ParsedCircuit,
  sys: CircuitSystem,
  cmd: Extract<AnalysisCmd, { kind: 'dc' }>,
  opSol: Float64Array,
  shortChannel: boolean,
  tempC: number,
  onProgress?: SpiceProgressCallback,
): SimulationResult {
  const t0 = performance.now();
  const xValues: number[] = [];
  const stepDir = cmd.stop >= cmd.start ? 1 : -1;
  const stepAbs = Math.max(1e-9, Math.abs(cmd.step));
  const totalSteps = Math.min(2000, Math.floor(Math.abs(cmd.stop - cmd.start) / stepAbs) + 1);

  const nodeSeries = new Map<string, number[]>();
  for (const name of sys.nodeNames) nodeSeries.set(name, []);
  const branchSeries = new Map<string, number[]>();
  for (const brName of sys.branchIndex.keys()) branchSeries.set(brName, []);

  let guess = opSol;
  for (let i = 0; i < totalSteps; i++) {
    const val = cmd.start + i * stepDir * stepAbs;
    if (onProgress && i % 20 === 0) {
      onProgress({ stage: '.dc', fraction: i / totalSteps });
    }
    xValues.push(val);
    const overrides = new Map<string, number>([[cmd.source, val]]);
    const res = solveNewtonRaphson(
      { circuit, sys, sourceOverrides: overrides, shortChannel, tempC },
      guess,
    );
    guess = res.sol;
    sys.nodeNames.forEach((nm, idx) => {
      nodeSeries.get(nm)?.push(res.sol[idx] ?? 0);
    });
    for (const [brName, brIdx] of sys.branchIndex.entries()) {
      branchSeries.get(brName)?.push(res.sol[brIdx] ?? 0);
    }
  }

  const traces: TraceSeries[] = [
    ...sys.nodeNames.map((name) => ({
      name: `V(${name})`,
      unit: 'V',
      values: nodeSeries.get(name) ?? [],
    })),
    ...Array.from(sys.branchIndex.keys()).map((brName) => ({
      name: `I(${brName})`,
      unit: 'A',
      values: branchSeries.get(brName) ?? [],
    })),
  ];

  return {
    title: circuit.title,
    analysisKind: 'dc',
    xLabel: cmd.source,
    xUnit: 'V',
    xValues,
    traces,
    opVoltages: extractNodeRecord(sys, opSol),
    opBranchCurrents: extractBranchRecord(sys, opSol),
    measurements: evaluateMeasurements(circuit.measCmds, xValues, traces),
    warnings: [],
    elapsedMs: Math.round(performance.now() - t0),
  };
}

function runTransient(
  circuit: ParsedCircuit,
  sys: CircuitSystem,
  cmd: Extract<AnalysisCmd, { kind: 'tran' }>,
  opSol: Float64Array,
  shortChannel: boolean,
  tempC: number,
  onProgress?: SpiceProgressCallback,
): SimulationResult {
  const t0 = performance.now();
  const maxStep = Math.max(1e-15, cmd.tStep);
  const tStop = Math.max(maxStep, cmd.tStop);
  let h = Math.min(maxStep, tStop / 50);
  let t = 0;

  let sol: Float64Array = cmd.uic ? new Float64Array(sys.size) : new Float64Array(opSol);
  const capCurrents = new Map<string, number>();
  const indVoltages = new Map<string, number>();

  const xValues: number[] = [];
  const nodeSeries = new Map<string, number[]>();
  for (const name of sys.nodeNames) nodeSeries.set(name, []);

  const recordPoint = (timePt: number, sVec: Float64Array) => {
    if (timePt < cmd.tStart) return;
    xValues.push(timePt);
    sys.nodeNames.forEach((nm, idx) => {
      nodeSeries.get(nm)?.push(sVec[idx] ?? 0);
    });
  };
  recordPoint(0, sol);

  let steps = 0;
  const maxSteps = 20000;
  while (t < tStop - 1e-16 && steps < maxSteps) {
    steps++;
    if (t + h > tStop) h = tStop - t;
    const tNext = t + h;
    if (onProgress && steps % 40 === 0) {
      onProgress({ stage: '.tran', fraction: Math.min(1, t / tStop) });
    }

    try {
      const res = solveNewtonRaphson(
        {
          circuit,
          sys,
          time: tNext,
          h,
          prevSol: sol,
          prevCapCurrents: capCurrents,
          prevIndVoltages: indVoltages,
          shortChannel,
          tempC,
        },
        sol,
      );

      // Update capacitor currents and inductor voltages via trapezoidal companion
      for (const capItem of res.capList) {
        if (capItem.cap <= 0) continue;
        const geq = (2 * capItem.cap) / h;
        const vPrev =
          (capItem.n1 >= 0 ? (sol[capItem.n1] ?? 0) : 0) -
          (capItem.n2 >= 0 ? (sol[capItem.n2] ?? 0) : 0);
        const vNext =
          (capItem.n1 >= 0 ? (res.sol[capItem.n1] ?? 0) : 0) -
          (capItem.n2 >= 0 ? (res.sol[capItem.n2] ?? 0) : 0);
        const iPrev = capCurrents.get(capItem.key) ?? 0;
        capCurrents.set(capItem.key, geq * (vNext - vPrev) - iPrev);
      }

      for (const el of circuit.elements) {
        if (el.kind === 'L') {
          const n1 = nodeIdx(sys, el.n1);
          const n2 = nodeIdx(sys, el.n2);
          const vNext = (n1 >= 0 ? (res.sol[n1] ?? 0) : 0) - (n2 >= 0 ? (res.sol[n2] ?? 0) : 0);
          indVoltages.set(el.name, vNext);
        }
      }

      sol = res.sol;
      t = tNext;
      recordPoint(t, sol);

      // Adaptive timestep adjustment
      if (res.iterations > 14 && h > maxStep / 32) {
        h = Math.max(maxStep / 32, h * 0.5);
      } else if (res.iterations <= 5 && h < maxStep) {
        h = Math.min(maxStep, h * 1.4);
      }
    } catch {
      if (h <= maxStep / 128) throw new Error(`Transient failed to converge at t=${t}`);
      h *= 0.5;
    }
  }

  const traces: TraceSeries[] = sys.nodeNames.map((name) => ({
    name: `V(${name})`,
    unit: 'V',
    values: nodeSeries.get(name) ?? [],
  }));

  return {
    title: circuit.title,
    analysisKind: 'tran',
    xLabel: 'Time',
    xUnit: 's',
    xValues,
    traces,
    opVoltages: extractNodeRecord(sys, opSol),
    opBranchCurrents: extractBranchRecord(sys, opSol),
    measurements: evaluateMeasurements(circuit.measCmds, xValues, traces),
    warnings: [],
    elapsedMs: Math.round(performance.now() - t0),
  };
}

export class BuiltInSpiceEngine implements SpiceEngineAdapter {
  public readonly name = 'VLSI Studio Built-In SPICE (MNA/NR)';

  simulate(
    netlistText: string,
    options: SimulationOptions = {},
    onProgress?: SpiceProgressCallback,
  ): SimulationResult {
    const t0 = performance.now();
    const circuit = parseSpiceNetlist(netlistText);
    const sys = buildCircuitSystem(circuit.elements);
    const shortChannel = options.shortChannel ?? false;
    const tempC = options.tempC ?? 27;

    if (onProgress) onProgress({ stage: '.op', fraction: 0.05 });
    const opRes = solveNewtonRaphson({ circuit, sys, shortChannel, tempC });

    const primary = circuit.analyses.find((a) => a.kind !== 'op') ??
      circuit.analyses[0] ?? { kind: 'op' };

    if (primary.kind === 'dc') {
      return runDcSweep(circuit, sys, primary, opRes.sol, shortChannel, tempC, onProgress);
    }
    if (primary.kind === 'tran') {
      return runTransient(circuit, sys, primary, opRes.sol, shortChannel, tempC, onProgress);
    }
    if (primary.kind === 'ac' || primary.kind === 'noise') {
      return runAcOrNoiseAnalysis(
        circuit,
        sys,
        opRes.sol,
        primary,
        shortChannel,
        tempC,
        onProgress,
      );
    }

    if (onProgress) onProgress({ stage: 'done', fraction: 1 });
    return {
      title: circuit.title,
      analysisKind: 'op',
      xLabel: 'Operating Point',
      xUnit: '',
      xValues: [0],
      traces: sys.nodeNames.map((nm, idx) => ({
        name: `V(${nm})`,
        unit: 'V',
        values: [opRes.sol[idx] ?? 0],
      })),
      opVoltages: extractNodeRecord(sys, opRes.sol),
      opBranchCurrents: extractBranchRecord(sys, opRes.sol),
      measurements: [],
      warnings: [],
      elapsedMs: Math.round(performance.now() - t0),
    };
  }
}

export const defaultSpiceEngine: SpiceEngineAdapter = new BuiltInSpiceEngine();
