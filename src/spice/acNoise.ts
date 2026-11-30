/**
 * Complex Small-Signal AC and Adjoint .NOISE solver.
 * Zero DOM or React dependencies.
 */

import { c, cAbs, cAdd, cArgDeg, cSub, solveComplexLinearSystem, type Complex } from './matrix';
import { EPS_OX, K_BOLTZMANN, evaluateDiode, evaluateMosfet, resolveMosModel } from './models';
import { nodeIdx, type CircuitSystem } from './stamps';
import type {
  AnalysisCmd,
  ParsedCircuit,
  SimulationResult,
  SpiceProgressCallback,
  TraceSeries,
} from './types';

function buildFreqGrid(
  sweepType: 'dec' | 'lin' | 'oct',
  points: number,
  fStart: number,
  fStop: number,
): number[] {
  const f0 = Math.max(1e-3, fStart);
  const f1 = Math.max(f0, fStop);
  const freqs: number[] = [];
  if (sweepType === 'lin') {
    const cnt = Math.max(2, points);
    for (let i = 0; i < cnt; i++) freqs.push(f0 + ((f1 - f0) * i) / (cnt - 1));
    return freqs;
  }
  const base = sweepType === 'oct' ? 2 : 10;
  const span = Math.log(f1 / f0) / Math.log(base);
  const total = Math.max(2, Math.round(span * points) + 1);
  for (let i = 0; i < total; i++) freqs.push(f0 * Math.pow(base, (span * i) / (total - 1)));
  return freqs;
}

function stampComplexConductance(m: Complex[][], n1: number, n2: number, y: Complex): void {
  if (n1 >= 0) {
    const r1 = m[n1];
    if (r1) {
      r1[n1] = cAdd(r1[n1] ?? c(0), y);
      if (n2 >= 0) r1[n2] = cSub(r1[n2] ?? c(0), y);
    }
  }
  if (n2 >= 0) {
    const r2 = m[n2];
    if (r2) {
      r2[n2] = cAdd(r2[n2] ?? c(0), y);
      if (n1 >= 0) r2[n1] = cSub(r2[n1] ?? c(0), y);
    }
  }
}

export function runAcOrNoiseAnalysis(
  circuit: ParsedCircuit,
  sys: CircuitSystem,
  opSol: Float64Array,
  cmd: Extract<AnalysisCmd, { kind: 'ac' | 'noise' }>,
  shortChannel: boolean,
  tempC: number,
  onProgress?: SpiceProgressCallback,
): SimulationResult {
  const t0 = performance.now();
  const freqs = buildFreqGrid(cmd.sweepType, cmd.points, cmd.fStart, cmd.fStop);
  const n = sys.size;
  const tempK = tempC + 273.15;

  const buildSmallSignalMatrix = (omega: number) => {
    const m: Complex[][] = Array.from({ length: n }, () => Array.from({ length: n }, () => c(0)));
    const rhs = Array.from({ length: n }, () => c(0));
    const noiseItems: Array<{ n1: number; n2: number; psdAtFreq: (f: number) => number }> = [];

    for (let i = 0; i < sys.numNodes; i++) {
      const r = m[i];
      if (r) r[i] = c(1e-12);
    }

    for (const el of circuit.elements) {
      if (el.kind === 'R') {
        const g = 1 / Math.max(1e-9, el.value);
        const n1 = nodeIdx(sys, el.n1);
        const n2 = nodeIdx(sys, el.n2);
        stampComplexConductance(m, n1, n2, c(g));
        const psd = 4 * K_BOLTZMANN * tempK * g;
        noiseItems.push({ n1, n2, psdAtFreq: () => psd });
      } else if (el.kind === 'C') {
        stampComplexConductance(
          m,
          nodeIdx(sys, el.n1),
          nodeIdx(sys, el.n2),
          c(0, omega * el.value),
        );
      } else if (el.kind === 'L') {
        const n1 = nodeIdx(sys, el.n1);
        const n2 = nodeIdx(sys, el.n2);
        const br = sys.branchIndex.get(el.name) ?? -1;
        if (br >= 0) {
          const rBr = m[br];
          if (n1 >= 0) {
            const r1 = m[n1];
            if (r1) r1[br] = c(1);
            if (rBr) rBr[n1] = c(1);
          }
          if (n2 >= 0) {
            const r2 = m[n2];
            if (r2) r2[br] = c(-1);
            if (rBr) rBr[n2] = c(-1);
          }
          if (rBr) rBr[br] = c(0, -omega * el.value);
        }
      } else if (el.kind === 'V') {
        const nP = nodeIdx(sys, el.nPlus);
        const nM = nodeIdx(sys, el.nMinus);
        const br = sys.branchIndex.get(el.name) ?? -1;
        if (br >= 0) {
          const rBr = m[br];
          if (nP >= 0) {
            const rp = m[nP];
            if (rp) rp[br] = c(1);
            if (rBr) rBr[nP] = c(1);
          }
          if (nM >= 0) {
            const rm = m[nM];
            if (rm) rm[br] = c(-1);
            if (rBr) rBr[nM] = c(-1);
          }
          const rad = (el.spec.acPhaseDeg * Math.PI) / 180;
          rhs[br] = c(el.spec.acMag * Math.cos(rad), el.spec.acMag * Math.sin(rad));
        }
      } else if (el.kind === 'I') {
        const nP = nodeIdx(sys, el.nPlus);
        const nM = nodeIdx(sys, el.nMinus);
        const rad = (el.spec.acPhaseDeg * Math.PI) / 180;
        const val = c(el.spec.acMag * Math.cos(rad), el.spec.acMag * Math.sin(rad));
        if (nP >= 0) rhs[nP] = cSub(rhs[nP] ?? c(0), val);
        if (nM >= 0) rhs[nM] = cAdd(rhs[nM] ?? c(0), val);
      } else if (el.kind === 'E') {
        const br = sys.branchIndex.get(el.name) ?? -1;
        if (br >= 0) {
          const rBr = m[br];
          const nOP = nodeIdx(sys, el.nOutPlus);
          const nOM = nodeIdx(sys, el.nOutMinus);
          const nIP = nodeIdx(sys, el.nInPlus);
          const nIM = nodeIdx(sys, el.nInMinus);
          if (nOP >= 0) {
            const r = m[nOP];
            if (r) r[br] = c(1);
            if (rBr) rBr[nOP] = c(1);
          }
          if (nOM >= 0) {
            const r = m[nOM];
            if (r) r[br] = c(-1);
            if (rBr) rBr[nOM] = c(-1);
          }
          if (nIP >= 0 && rBr) rBr[nIP] = c(-el.gain);
          if (nIM >= 0 && rBr) rBr[nIM] = c(el.gain);
        }
      } else if (el.kind === 'G') {
        const nOP = nodeIdx(sys, el.nOutPlus);
        const nOM = nodeIdx(sys, el.nOutMinus);
        const nIP = nodeIdx(sys, el.nInPlus);
        const nIM = nodeIdx(sys, el.nInMinus);
        if (nOP >= 0) {
          const r = m[nOP];
          if (r && nIP >= 0) r[nIP] = cAdd(r[nIP] ?? c(0), c(el.gm));
          if (r && nIM >= 0) r[nIM] = cSub(r[nIM] ?? c(0), c(el.gm));
        }
        if (nOM >= 0) {
          const r = m[nOM];
          if (r && nIP >= 0) r[nIP] = cSub(r[nIP] ?? c(0), c(el.gm));
          if (r && nIM >= 0) r[nIM] = cAdd(r[nIM] ?? c(0), c(el.gm));
        }
      } else if (el.kind === 'D') {
        const na = nodeIdx(sys, el.anode);
        const nc = nodeIdx(sys, el.cathode);
        const vd = (na >= 0 ? (opSol[na] ?? 0) : 0) - (nc >= 0 ? (opSol[nc] ?? 0) : 0);
        const ev = evaluateDiode(vd, circuit.models[el.model], tempC);
        stampComplexConductance(m, na, nc, c(ev.gd, omega * ev.cd));
      } else {
        const nd = nodeIdx(sys, el.drain);
        const ng = nodeIdx(sys, el.gate);
        const ns = nodeIdx(sys, el.source);
        const nb = nodeIdx(sys, el.body);
        const ev = evaluateMosfet(
          resolveMosModel(
            circuit.models[el.model],
            el.model.toLowerCase().includes('p') ? 'pmos' : 'nmos',
          ),
          el.w,
          el.l,
          ng >= 0 ? (opSol[ng] ?? 0) : 0,
          nd >= 0 ? (opSol[nd] ?? 0) : 0,
          ns >= 0 ? (opSol[ns] ?? 0) : 0,
          nb >= 0 ? (opSol[nb] ?? 0) : 0,
          el.as,
          el.ad,
          el.ps,
          el.pd,
          shortChannel,
        );
        const effS = ev.reversed ? nd : ns;
        const effD = ev.reversed ? ns : nd;
        stampComplexConductance(m, effD, effS, c(ev.gds));
        const stampVccsC = (ctrl: number, gVal: number) => {
          if (effD >= 0) {
            const rd = m[effD];
            if (rd && ctrl >= 0) rd[ctrl] = cAdd(rd[ctrl] ?? c(0), c(gVal));
            if (rd && effS >= 0) rd[effS] = cSub(rd[effS] ?? c(0), c(gVal));
          }
          if (effS >= 0) {
            const rs = m[effS];
            if (rs && ctrl >= 0) rs[ctrl] = cSub(rs[ctrl] ?? c(0), c(gVal));
            if (rs && effS >= 0) rs[effS] = cAdd(rs[effS] ?? c(0), c(gVal));
          }
        };
        stampVccsC(ng, ev.gm);
        stampVccsC(nb, ev.gmb);
        stampComplexConductance(m, ng, effS, c(0, omega * ev.cgs));
        stampComplexConductance(m, ng, effD, c(0, omega * ev.cgd));
        stampComplexConductance(m, ng, nb, c(0, omega * ev.cgb));
        stampComplexConductance(m, nb, ns, c(0, omega * ev.cbs));
        stampComplexConductance(m, nb, nd, c(0, omega * ev.cbd));

        const mosModel = resolveMosModel(circuit.models[el.model]);
        const cox = EPS_OX / mosModel.tox;
        const thermalPsd = (8 / 3) * K_BOLTZMANN * tempK * (ev.gm + ev.gds);
        const flickerNum = mosModel.kf * Math.pow(Math.max(1e-12, Math.abs(ev.ids)), mosModel.af);
        const flickerDen = Math.max(1e-30, cox * el.w * el.l);
        noiseItems.push({
          n1: effD,
          n2: effS,
          psdAtFreq: (freq) => thermalPsd + flickerNum / (flickerDen * Math.max(1e-3, freq)),
        });
      }
    }

    return { m, rhs, noiseItems };
  };

  if (cmd.kind === 'ac') {
    const nodeVals = new Map<string, { mag: number[]; phase: number[] }>();
    for (const name of sys.nodeNames) nodeVals.set(name, { mag: [], phase: [] });

    freqs.forEach((f, idx) => {
      if (onProgress && idx % 10 === 0) onProgress({ stage: '.ac', fraction: idx / freqs.length });
      const { m, rhs } = buildSmallSignalMatrix(2 * Math.PI * f);
      const sol = solveComplexLinearSystem(m, rhs);
      sys.nodeNames.forEach((name, nIdx) => {
        const val = sol[nIdx] ?? c(0);
        const entry = nodeVals.get(name);
        if (entry) {
          entry.mag.push(cAbs(val));
          entry.phase.push(cArgDeg(val));
        }
      });
    });

    const traces: TraceSeries[] = sys.nodeNames.map((name) => {
      const entry = nodeVals.get(name);
      return {
        name: `V(${name})`,
        unit: 'V',
        values: entry?.mag ?? [],
        phaseDeg: entry?.phase ?? [],
      };
    });

    return {
      title: circuit.title,
      analysisKind: 'ac',
      xLabel: 'Frequency',
      xUnit: 'Hz',
      xValues: freqs,
      traces,
      opVoltages: Object.fromEntries(sys.nodeNames.map((nm, i) => [nm, opSol[i] ?? 0])),
      opBranchCurrents: {},
      measurements: [],
      warnings: [],
      elapsedMs: Math.round(performance.now() - t0),
    };
  }

  const onoiseArr: number[] = [];
  const inoiseArr: number[] = [];
  const outIdx = nodeIdx(sys, cmd.outNode);
  const refIdx = nodeIdx(sys, cmd.refNode);
  const srcBr = sys.branchIndex.get(cmd.srcName) ?? -1;

  freqs.forEach((f, idx) => {
    if (onProgress && idx % 10 === 0) onProgress({ stage: '.noise', fraction: idx / freqs.length });
    const { m, noiseItems } = buildSmallSignalMatrix(2 * Math.PI * f);
    const mT: Complex[][] = Array.from({ length: n }, (_, r) =>
      Array.from({ length: n }, (__, col) => m[col]?.[r] ?? c(0)),
    );
    const adjRhs = Array.from({ length: n }, () => c(0));
    if (outIdx >= 0) adjRhs[outIdx] = c(1);
    if (refIdx >= 0) adjRhs[refIdx] = c(-1);
    const z = solveComplexLinearSystem(mT, adjRhs);

    let totalOutPsd = 0;
    for (const item of noiseItems) {
      const za = item.n1 >= 0 ? (z[item.n1] ?? c(0)) : c(0);
      const zb = item.n2 >= 0 ? (z[item.n2] ?? c(0)) : c(0);
      const tfMag = cAbs(cSub(za, zb));
      totalOutPsd += tfMag * tfMag * item.psdAtFreq(f);
    }

    let gainMag = 1;
    if (srcBr >= 0) {
      const srcRhs = Array.from({ length: n }, () => c(0));
      srcRhs[srcBr] = c(1);
      const solSrc = solveComplexLinearSystem(m, srcRhs);
      const vOut = cSub(
        outIdx >= 0 ? (solSrc[outIdx] ?? c(0)) : c(0),
        refIdx >= 0 ? (solSrc[refIdx] ?? c(0)) : c(0),
      );
      gainMag = Math.max(1e-12, cAbs(vOut));
    }

    const onoise = Math.sqrt(Math.max(0, totalOutPsd));
    onoiseArr.push(onoise);
    inoiseArr.push(onoise / gainMag);
  });

  let integralSq = 0;
  for (let i = 0; i < freqs.length - 1; i++) {
    const f0 = freqs[i] ?? 0;
    const f1 = freqs[i + 1] ?? f0;
    const s0 = Math.pow(onoiseArr[i] ?? 0, 2);
    const s1 = Math.pow(onoiseArr[i + 1] ?? 0, 2);
    integralSq += 0.5 * (s0 + s1) * (f1 - f0);
  }

  return {
    title: circuit.title,
    analysisKind: 'noise',
    xLabel: 'Frequency',
    xUnit: 'Hz',
    xValues: freqs,
    traces: [
      { name: 'onoise_spectrum', unit: 'V/√Hz', values: onoiseArr },
      { name: 'inoise_spectrum', unit: 'V/√Hz', values: inoiseArr },
    ],
    opVoltages: Object.fromEntries(sys.nodeNames.map((nm, i) => [nm, opSol[i] ?? 0])),
    opBranchCurrents: {},
    integratedNoiseVrms: Math.sqrt(Math.max(0, integralSq)),
    measurements: [],
    warnings: [],
    elapsedMs: Math.round(performance.now() - t0),
  };
}
