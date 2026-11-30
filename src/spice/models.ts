/**
 * Semiconductor device models shared between SPICE Simulator (Phase 5) and Physics Views (Phase 7).
 * Includes Level-1 MOSFET (+ body effect, lambda, Meyer caps, junction caps, optional short-channel),
 * Diode with pnjlim, and thermal/flicker noise parameters.
 * Zero DOM or React dependencies.
 */

import type { SpiceModelDef } from './types';

export const K_BOLTZMANN = 1.380649e-23;
export const Q_ELECTRON = 1.602176634e-19;
export const EPS_OX = 3.9 * 8.854187817e-12;

export interface MosModelParams {
  readonly polarity: 1 | -1; // +1 NMOS, -1 PMOS
  readonly vto: number;
  readonly kp: number;
  readonly gamma: number;
  readonly phi: number;
  readonly lambda: number;
  readonly tox: number;
  readonly cj: number;
  readonly cjsw: number;
  readonly kf: number;
  readonly af: number;
  readonly esat: number;
}

export const DEFAULT_NMOS_MODEL: MosModelParams = {
  polarity: 1,
  vto: 0.45,
  kp: 180e-6,
  gamma: 0.45,
  phi: 0.7,
  lambda: 0.08,
  tox: 4.1e-9,
  cj: 1.0e-3,
  cjsw: 2.5e-10,
  kf: 1e-24,
  af: 1.0,
  esat: 4.5e6,
};

export const DEFAULT_PMOS_MODEL: MosModelParams = {
  polarity: -1,
  vto: -0.45,
  kp: 65e-6,
  gamma: 0.42,
  phi: 0.7,
  lambda: 0.1,
  tox: 4.1e-9,
  cj: 1.1e-3,
  cjsw: 2.8e-10,
  kf: 5e-25,
  af: 1.0,
  esat: 6.5e6,
};

export function resolveMosModel(
  def?: SpiceModelDef,
  fallbackType: 'nmos' | 'pmos' = 'nmos',
): MosModelParams {
  const isPmos = def ? def.type === 'pmos' : fallbackType === 'pmos';
  const base = isPmos ? DEFAULT_PMOS_MODEL : DEFAULT_NMOS_MODEL;
  if (!def) return base;
  const p = def.params;
  return {
    polarity: isPmos ? -1 : 1,
    vto: p.VTO ?? base.vto,
    kp: p.KP ?? base.kp,
    gamma: p.GAMMA ?? base.gamma,
    phi: p.PHI ?? base.phi,
    lambda: p.LAMBDA ?? base.lambda,
    tox: p.TOX ?? base.tox,
    cj: p.CJ ?? base.cj,
    cjsw: p.CJSW ?? base.cjsw,
    kf: p.KF ?? base.kf,
    af: p.AF ?? base.af,
    esat: p.ESAT ?? base.esat,
  };
}

export interface MosEvalResult {
  readonly region: 'cutoff' | 'triode' | 'saturation';
  readonly ids: number; // positive from D->S for NMOS, S->D (signed drain current into D) for unified stamping
  readonly gm: number;
  readonly gds: number;
  readonly gmb: number;
  readonly vth: number;
  readonly cgs: number;
  readonly cgd: number;
  readonly cgb: number;
  readonly cbs: number;
  readonly cbd: number;
  readonly reversed: boolean;
}

/**
 * Evaluates Level-1 MOSFET DC current, conductances, and Meyer capacitances.
 * Returned `ids` is current flowing INTO drain and OUT of source (signed by polarity & reversal).
 */
export function evaluateMosfet(
  model: MosModelParams,
  w: number,
  l: number,
  vg: number,
  vd: number,
  vs: number,
  vb: number,
  asArea = 0,
  adArea = 0,
  psPerim = 0,
  pdPerim = 0,
  shortChannel = false,
): MosEvalResult {
  const pol = model.polarity;
  // Normalize to positive-polarity frame
  let vgs = pol * (vg - vs);
  let vds = pol * (vd - vs);
  let vbs = pol * (vb - vs);
  let reversed = false;

  if (vds < 0) {
    reversed = true;
    vgs = pol * (vg - vd);
    vbs = pol * (vb - vd);
    vds = -vds;
  }

  const vtoAbs = Math.abs(model.vto);
  const vsb = Math.max(-0.5, -vbs);
  const sqrtArg = Math.max(0.05, model.phi + vsb);
  const sqrtPhi = Math.sqrt(model.phi);
  const vth = vtoAbs + model.gamma * (Math.sqrt(sqrtArg) - sqrtPhi);
  const dvthDvsb = model.gamma / (2 * Math.sqrt(sqrtArg));

  const beta = model.kp * (w / Math.max(1e-9, l));
  const cox = EPS_OX / model.tox;
  const cgateTotal = cox * w * l;

  const vov = vgs - vth;
  let idRaw = 0;
  let gm = 0;
  let gds = 1e-12;
  let gmb = 0;
  let region: MosEvalResult['region'] = 'cutoff';
  let cgs = 0;
  let cgd = 0;
  let cgb = cgateTotal;

  if (vov <= 0) {
    // Subthreshold tail for smooth NR convergence near Vth
    const sub = Math.exp(Math.max(-30, vov / 0.08));
    idRaw = 1e-11 * (w / l) * sub * (1 - Math.exp(-vds / 0.026));
    gm = idRaw / 0.08;
    gds = 1e-11 * (w / l) * sub * (Math.exp(-vds / 0.026) / 0.026) + 1e-12;
    cgb = cgateTotal * 0.8;
    cgs = cgateTotal * 0.05;
    cgd = cgateTotal * 0.05;
  } else if (vds < vov) {
    region = 'triode';
    const baseId = beta * (vov * vds - 0.5 * vds * vds);
    const clm = 1 + model.lambda * vds;
    const sc = shortChannel ? 1 / (1 + vds / (model.esat * l)) : 1;
    idRaw = baseId * clm * sc;
    gm = beta * vds * clm * sc;
    gds = (beta * (vov - vds) * clm + baseId * model.lambda) * sc + 1e-12;
    gmb = gm * dvthDvsb;
    cgs = 0.5 * cgateTotal;
    cgd = 0.5 * cgateTotal;
    cgb = 0;
  } else {
    region = 'saturation';
    const baseId = 0.5 * beta * vov * vov;
    const clm = 1 + model.lambda * vds;
    const sc = shortChannel ? 1 / (1 + vov / (model.esat * l)) : 1;
    idRaw = baseId * clm * sc;
    gm = beta * vov * clm * sc;
    gds = baseId * model.lambda * sc + 1e-12;
    gmb = gm * dvthDvsb;
    cgs = (2 / 3) * cgateTotal;
    cgd = 0.05 * cgateTotal;
    cgb = 0;
  }

  // Overlap / fringing gate caps
  const cov = cox * 0.15 * 0.18e-6 * w;
  cgs += cov;
  cgd += cov;

  const cbs = model.cj * asArea + model.cjsw * psPerim + 1e-16;
  const cbd = model.cj * adArea + model.cjsw * pdPerim + 1e-16;

  const ids = pol * (reversed ? -idRaw : idRaw);
  return { region, ids, gm, gds, gmb, vth: pol * vth, cgs, cgd, cgb, cbs, cbd, reversed };
}

export interface DiodeEvalResult {
  readonly id: number;
  readonly gd: number;
  readonly cd: number;
}

export function evaluateDiode(vd: number, def?: SpiceModelDef, tempC = 27): DiodeEvalResult {
  const is = def?.params.IS ?? 1e-14;
  const n = def?.params.N ?? 1.0;
  const cjo = def?.params.CJO ?? 1e-15;
  const vt = (K_BOLTZMANN * (tempC + 273.15)) / Q_ELECTRON;
  const nVt = n * vt;
  const vCrit = nVt * Math.log(nVt / (Math.SQRT2 * is));
  const vLim = Math.min(vd, Math.max(-5, vCrit + 0.3));
  const expTerm = Math.exp(Math.max(-40, Math.min(40, vLim / nVt)));
  const id = is * (expTerm - 1) + 1e-12 * vd;
  const gd = (is / nVt) * expTerm + 1e-12;
  return { id, gd, cd: cjo };
}
