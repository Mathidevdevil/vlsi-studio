/**
 * MNA system builder, source waveform evaluator, and DC/Transient Newton-Raphson + gmin stepping.
 * Zero DOM or React dependencies.
 */

import { solveRealLinearSystem } from './matrix';
import { evaluateDiode, evaluateMosfet, resolveMosModel } from './models';
import type { ParsedCircuit, SourceSpec, SpiceElement } from './types';

export interface CircuitSystem {
  readonly nodeIndex: ReadonlyMap<string, number>;
  readonly nodeNames: readonly string[];
  readonly branchIndex: ReadonlyMap<string, number>;
  readonly numNodes: number;
  readonly size: number;
}

export function buildCircuitSystem(elements: readonly SpiceElement[]): CircuitSystem {
  const nodeIndex = new Map<string, number>();
  const nodeNames: string[] = [];
  const addNode = (raw: string) => {
    const name = raw.toUpperCase() === 'GND' ? '0' : raw;
    if (name === '0' || nodeIndex.has(name)) return;
    nodeIndex.set(name, nodeNames.length);
    nodeNames.push(name);
  };

  for (const el of elements) {
    switch (el.kind) {
      case 'R':
      case 'C':
      case 'L':
        addNode(el.n1);
        addNode(el.n2);
        break;
      case 'V':
      case 'I':
        addNode(el.nPlus);
        addNode(el.nMinus);
        break;
      case 'D':
        addNode(el.anode);
        addNode(el.cathode);
        break;
      case 'M':
        addNode(el.drain);
        addNode(el.gate);
        addNode(el.source);
        addNode(el.body);
        break;
      case 'E':
      case 'G':
        addNode(el.nOutPlus);
        addNode(el.nOutMinus);
        addNode(el.nInPlus);
        addNode(el.nInMinus);
        break;
    }
  }

  const branchIndex = new Map<string, number>();
  let nextBranch = nodeNames.length;
  for (const el of elements) {
    if (el.kind === 'V' || el.kind === 'L' || el.kind === 'E') {
      branchIndex.set(el.name, nextBranch++);
    }
  }

  return { nodeIndex, nodeNames, branchIndex, numNodes: nodeNames.length, size: nextBranch };
}

export function nodeIdx(sys: CircuitSystem, raw: string): number {
  const name = raw.toUpperCase() === 'GND' ? '0' : raw;
  if (name === '0') return -1;
  return sys.nodeIndex.get(name) ?? -1;
}

export function evalSourceAtTime(spec: SourceSpec, t: number): number {
  const w = spec.waveform;
  if (w.kind === 'dc') return w.value;
  if (w.kind === 'sin') {
    if (t <= w.td) return w.vo;
    const dt = t - w.td;
    return w.vo + w.va * Math.exp(-w.theta * dt) * Math.sin(2 * Math.PI * w.freq * dt);
  }
  if (w.kind === 'pwl') {
    const pts = w.points;
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (!first || !last) return spec.dc;
    if (t <= first.t) return first.v;
    if (t >= last.t) return last.v;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (a && b && t >= a.t && t <= b.t) {
        const dt = b.t - a.t;
        return dt === 0 ? b.v : a.v + ((b.v - a.v) * (t - a.t)) / dt;
      }
    }
    return last.v;
  }
  if (t <= w.td) return w.v1;
  const per = w.per > 0 ? w.per : 1;
  const phase = (t - w.td) % per;
  if (phase < w.tr) return w.tr > 0 ? w.v1 + ((w.v2 - w.v1) * phase) / w.tr : w.v2;
  if (phase < w.tr + w.pw) return w.v2;
  if (phase < w.tr + w.pw + w.tf) {
    return w.tf > 0 ? w.v2 + ((w.v1 - w.v2) * (phase - w.tr - w.pw)) / w.tf : w.v1;
  }
  return w.v1;
}

function stampConductance(a: Float64Array[], n1: number, n2: number, g: number): void {
  if (n1 >= 0) {
    const r = a[n1];
    if (r) {
      r[n1] = (r[n1] ?? 0) + g;
      if (n2 >= 0) r[n2] = (r[n2] ?? 0) - g;
    }
  }
  if (n2 >= 0) {
    const r = a[n2];
    if (r) {
      r[n2] = (r[n2] ?? 0) + g;
      if (n1 >= 0) r[n1] = (r[n1] ?? 0) - g;
    }
  }
}

function stampRhsCurrent(b: Float64Array, nPlus: number, nMinus: number, current: number): void {
  if (nPlus >= 0) b[nPlus] = (b[nPlus] ?? 0) - current;
  if (nMinus >= 0) b[nMinus] = (b[nMinus] ?? 0) + current;
}

export interface NrStepContext {
  readonly circuit: ParsedCircuit;
  readonly sys: CircuitSystem;
  readonly sourceOverrides?: ReadonlyMap<string, number>;
  readonly time?: number;
  readonly h?: number;
  readonly prevSol?: Float64Array;
  readonly prevCapCurrents?: Map<string, number>;
  readonly prevIndVoltages?: Map<string, number>;
  readonly shortChannel: boolean;
  readonly tempC: number;
}

export function solveNewtonRaphson(
  ctx: NrStepContext,
  initialGuess?: Float64Array,
): {
  sol: Float64Array;
  iterations: number;
  capList: Array<{ key: string; n1: number; n2: number; cap: number }>;
} {
  const { sys, circuit } = ctx;
  const n = sys.size;
  if (n === 0) return { sol: new Float64Array(0), iterations: 0, capList: [] };

  const gminSchedule = initialGuess ? [1e-12] : [1e-4, 1e-7, 1e-10, 1e-12];
  let x: Float64Array = initialGuess ? new Float64Array(initialGuess) : new Float64Array(n);
  let totalIters = 0;
  let lastCaps: Array<{ key: string; n1: number; n2: number; cap: number }> = [];

  for (const gmin of gminSchedule) {
    for (let iter = 0; iter < 60; iter++) {
      totalIters++;
      const a: Float64Array[] = Array.from({ length: n }, () => new Float64Array(n));
      const b = new Float64Array(n);
      const caps: Array<{ key: string; n1: number; n2: number; cap: number }> = [];

      for (let i = 0; i < sys.numNodes; i++) {
        const row = a[i];
        if (row) row[i] = (row[i] ?? 0) + gmin;
      }

      for (const el of circuit.elements) {
        if (el.kind === 'R') {
          stampConductance(
            a,
            nodeIdx(sys, el.n1),
            nodeIdx(sys, el.n2),
            1 / Math.max(1e-9, el.value),
          );
        } else if (el.kind === 'C') {
          caps.push({
            key: el.name,
            n1: nodeIdx(sys, el.n1),
            n2: nodeIdx(sys, el.n2),
            cap: el.value,
          });
        } else if (el.kind === 'L') {
          const n1 = nodeIdx(sys, el.n1);
          const n2 = nodeIdx(sys, el.n2);
          const br = sys.branchIndex.get(el.name) ?? -1;
          if (br >= 0) {
            const brRow = a[br];
            if (n1 >= 0) {
              const r1 = a[n1];
              if (r1) r1[br] = (r1[br] ?? 0) + 1;
              if (brRow) brRow[n1] = (brRow[n1] ?? 0) + 1;
            }
            if (n2 >= 0) {
              const r2 = a[n2];
              if (r2) r2[br] = (r2[br] ?? 0) - 1;
              if (brRow) brRow[n2] = (brRow[n2] ?? 0) - 1;
            }
            if (ctx.h && ctx.h > 0 && ctx.prevSol) {
              const req = (2 * el.value) / ctx.h;
              if (brRow) brRow[br] = (brRow[br] ?? 0) - req;
              const prevI = ctx.prevSol[br] ?? 0;
              const prevV = ctx.prevIndVoltages?.get(el.name) ?? 0;
              b[br] = -(req * prevI + prevV);
            } else if (brRow) {
              brRow[br] = -1e-6;
            }
          }
        } else if (el.kind === 'V') {
          const nPlus = nodeIdx(sys, el.nPlus);
          const nMinus = nodeIdx(sys, el.nMinus);
          const br = sys.branchIndex.get(el.name) ?? -1;
          const val =
            ctx.sourceOverrides?.get(el.name) ??
            (ctx.time !== undefined ? evalSourceAtTime(el.spec, ctx.time) : el.spec.dc);
          if (br >= 0) {
            const brRow = a[br];
            if (nPlus >= 0) {
              const rp = a[nPlus];
              if (rp) rp[br] = (rp[br] ?? 0) + 1;
              if (brRow) brRow[nPlus] = (brRow[nPlus] ?? 0) + 1;
            }
            if (nMinus >= 0) {
              const rm = a[nMinus];
              if (rm) rm[br] = (rm[br] ?? 0) - 1;
              if (brRow) brRow[nMinus] = (brRow[nMinus] ?? 0) - 1;
            }
            b[br] = val;
          }
        } else if (el.kind === 'I') {
          const val =
            ctx.sourceOverrides?.get(el.name) ??
            (ctx.time !== undefined ? evalSourceAtTime(el.spec, ctx.time) : el.spec.dc);
          stampRhsCurrent(b, nodeIdx(sys, el.nPlus), nodeIdx(sys, el.nMinus), val);
        } else if (el.kind === 'E') {
          const br = sys.branchIndex.get(el.name) ?? -1;
          if (br >= 0) {
            const brRow = a[br];
            const nOP = nodeIdx(sys, el.nOutPlus);
            const nOM = nodeIdx(sys, el.nOutMinus);
            const nIP = nodeIdx(sys, el.nInPlus);
            const nIM = nodeIdx(sys, el.nInMinus);
            if (nOP >= 0) {
              const rop = a[nOP];
              if (rop) rop[br] = (rop[br] ?? 0) + 1;
              if (brRow) brRow[nOP] = (brRow[nOP] ?? 0) + 1;
            }
            if (nOM >= 0) {
              const rom = a[nOM];
              if (rom) rom[br] = (rom[br] ?? 0) - 1;
              if (brRow) brRow[nOM] = (brRow[nOM] ?? 0) - 1;
            }
            if (nIP >= 0 && brRow) brRow[nIP] = (brRow[nIP] ?? 0) - el.gain;
            if (nIM >= 0 && brRow) brRow[nIM] = (brRow[nIM] ?? 0) + el.gain;
          }
        } else if (el.kind === 'G') {
          const nOP = nodeIdx(sys, el.nOutPlus);
          const nOM = nodeIdx(sys, el.nOutMinus);
          const nIP = nodeIdx(sys, el.nInPlus);
          const nIM = nodeIdx(sys, el.nInMinus);
          if (nOP >= 0) {
            const r = a[nOP];
            if (r && nIP >= 0) r[nIP] = (r[nIP] ?? 0) + el.gm;
            if (r && nIM >= 0) r[nIM] = (r[nIM] ?? 0) - el.gm;
          }
          if (nOM >= 0) {
            const r = a[nOM];
            if (r && nIP >= 0) r[nIP] = (r[nIP] ?? 0) - el.gm;
            if (r && nIM >= 0) r[nIM] = (r[nIM] ?? 0) + el.gm;
          }
        } else if (el.kind === 'D') {
          const na = nodeIdx(sys, el.anode);
          const nc = nodeIdx(sys, el.cathode);
          const vd = (na >= 0 ? (x[na] ?? 0) : 0) - (nc >= 0 ? (x[nc] ?? 0) : 0);
          const ev = evaluateDiode(vd, circuit.models[el.model], ctx.tempC);
          stampConductance(a, na, nc, ev.gd);
          stampRhsCurrent(b, na, nc, ev.id - ev.gd * vd);
          caps.push({ key: `${el.name}_cd`, n1: na, n2: nc, cap: ev.cd });
        } else {
          const nd = nodeIdx(sys, el.drain);
          const ng = nodeIdx(sys, el.gate);
          const ns = nodeIdx(sys, el.source);
          const nb = nodeIdx(sys, el.body);
          const vd = nd >= 0 ? (x[nd] ?? 0) : 0;
          const vg = ng >= 0 ? (x[ng] ?? 0) : 0;
          const vs = ns >= 0 ? (x[ns] ?? 0) : 0;
          const vb = nb >= 0 ? (x[nb] ?? 0) : 0;
          const ev = evaluateMosfet(
            resolveMosModel(
              circuit.models[el.model],
              el.model.toLowerCase().includes('p') ? 'pmos' : 'nmos',
            ),
            el.w,
            el.l,
            vg,
            vd,
            vs,
            vb,
            el.as,
            el.ad,
            el.ps,
            el.pd,
            ctx.shortChannel,
          );

          const effS = ev.reversed ? nd : ns;
          const effD = ev.reversed ? ns : nd;
          const vEffD = effD >= 0 ? (x[effD] ?? 0) : 0;
          const vEffS = effS >= 0 ? (x[effS] ?? 0) : 0;
          stampConductance(a, effD, effS, ev.gds);

          const stampVccs = (ctrl: number, gVal: number) => {
            if (effD >= 0) {
              const rd = a[effD];
              if (rd && ctrl >= 0) rd[ctrl] = (rd[ctrl] ?? 0) + gVal;
              if (rd && effS >= 0) rd[effS] = (rd[effS] ?? 0) - gVal;
            }
            if (effS >= 0) {
              const rs = a[effS];
              if (rs && ctrl >= 0) rs[ctrl] = (rs[ctrl] ?? 0) - gVal;
              if (rs && effS >= 0) rs[effS] = (rs[effS] ?? 0) + gVal;
            }
          };
          stampVccs(ng, ev.gm);
          stampVccs(nb, ev.gmb);

          const idIntoEffD = ev.reversed ? -ev.ids : ev.ids;
          const ieq =
            idIntoEffD - ev.gds * (vEffD - vEffS) - ev.gm * (vg - vEffS) - ev.gmb * (vb - vEffS);
          stampRhsCurrent(b, effD, effS, ieq);

          caps.push(
            { key: `${el.name}_cgs`, n1: ng, n2: effS, cap: ev.cgs },
            { key: `${el.name}_cgd`, n1: ng, n2: effD, cap: ev.cgd },
            { key: `${el.name}_cgb`, n1: ng, n2: nb, cap: ev.cgb },
            { key: `${el.name}_cbs`, n1: nb, n2: ns, cap: ev.cbs },
            { key: `${el.name}_cbd`, n1: nb, n2: nd, cap: ev.cbd },
          );
        }
      }

      if (ctx.h && ctx.h > 0 && ctx.prevSol) {
        for (const capItem of caps) {
          if (capItem.cap <= 0) continue;
          const geq = (2 * capItem.cap) / ctx.h;
          stampConductance(a, capItem.n1, capItem.n2, geq);
          const vPrev =
            (capItem.n1 >= 0 ? (ctx.prevSol[capItem.n1] ?? 0) : 0) -
            (capItem.n2 >= 0 ? (ctx.prevSol[capItem.n2] ?? 0) : 0);
          const iPrev = ctx.prevCapCurrents?.get(capItem.key) ?? 0;
          const ieq = geq * vPrev + iPrev;
          stampRhsCurrent(b, capItem.n1, capItem.n2, -ieq);
        }
      }

      const xNext = solveRealLinearSystem(a, b);
      let maxDelta = 0;
      for (let i = 0; i < sys.numNodes; i++) {
        const diff = Math.abs((xNext[i] ?? 0) - (x[i] ?? 0));
        if (diff > maxDelta) maxDelta = diff;
      }

      if (maxDelta > 0.5) {
        const alpha = 0.5 / maxDelta;
        for (let i = 0; i < n; i++) {
          x[i] = (x[i] ?? 0) + alpha * ((xNext[i] ?? 0) - (x[i] ?? 0));
        }
      } else {
        x = xNext;
      }
      lastCaps = caps;
      if (maxDelta < 1e-6) break;
    }
  }

  return { sol: x, iterations: totalIters, capList: lastCaps };
}
