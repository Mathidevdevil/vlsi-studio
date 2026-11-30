/**
 * Pure semiconductor device physics equations for Phase 7:
 * - MOSFET operating curves using the exact same Level-1/short-channel model as SPICE
 * - MOS-capacitor energy bands & threshold voltage
 * - PN-junction depletion width & junction capacitance
 * Zero DOM or React dependencies.
 */

import { DEFAULT_NMOS_MODEL, EPS_OX, Q_ELECTRON, evaluateMosfet } from '../spice/models';

export const NI_SI_CM3 = 1.45e10;
export const EPS_SI_F_CM = 11.7 * 8.854187817e-14;
export const VT_300K = 0.025852;
export const EG_SI_EV = 1.12;

export interface MosCapResult {
  readonly regime: 'accumulation' | 'depletion' | 'inversion';
  readonly phiF: number;
  readonly vfb: number;
  readonly vth: number;
  readonly coxFfPerUm2: number;
  readonly psiS: number;
  readonly depletionWidthNm: number;
}

export function computeMosCapacitor(naCm3: number, toxNm: number, vgV: number): MosCapResult {
  const na = Math.max(1e14, naCm3);
  const toxM = Math.max(1e-9, toxNm * 1e-9);
  const phiF = VT_300K * Math.log(na / NI_SI_CM3);
  const coxFPerCm2 = (EPS_OX * 1e-2) / (toxNm * 1e-7); // EPS_OX is F/m -> F/cm = *1e-2
  const coxFfPerUm2 = (EPS_OX / toxM) * 1e3; // F/m^2 * (1e-12 m^2/um^2) * 1e15 fF/F = * 1e3

  // N+ poly gate on p-type body: Phi_ms ~ -(Eg/2 + phiF)
  const phiMs = -(EG_SI_EV / 2 + phiF);
  const vfb = phiMs;
  const qdMaxCPerCm2 = Math.sqrt(2 * EPS_SI_F_CM * Q_ELECTRON * na * (2 * phiF));
  const vth = vfb + 2 * phiF + qdMaxCPerCm2 / coxFPerCm2;

  let regime: MosCapResult['regime'] = 'depletion';
  let psiS = 0;
  if (vgV <= vfb) {
    regime = 'accumulation';
    psiS = Math.max(-0.4, (vgV - vfb) * 0.25);
  } else if (vgV >= vth) {
    regime = 'inversion';
    psiS = 2 * phiF + Math.min(0.15, (vgV - vth) * 0.05);
  } else {
    regime = 'depletion';
    const frac = (vgV - vfb) / Math.max(1e-6, vth - vfb);
    psiS = frac * 2 * phiF;
  }

  const wDepCm =
    psiS > 0 ? Math.sqrt((2 * EPS_SI_F_CM * Math.min(psiS, 2 * phiF)) / (Q_ELECTRON * na)) : 0;

  return {
    regime,
    phiF,
    vfb,
    vth,
    coxFfPerUm2,
    psiS,
    depletionWidthNm: wDepCm * 1e7,
  };
}

export interface PnJunctionResult {
  readonly vbiV: number;
  readonly totalWidthNm: number;
  readonly xpNm: number;
  readonly xnNm: number;
  readonly eMaxVPerCm: number;
  readonly cjFfPerUm2: number;
  readonly totalCapFf: number;
}

export function computePnJunction(
  naCm3: number,
  ndCm3: number,
  vReverseV: number,
  areaUm2 = 10,
): PnJunctionResult {
  const na = Math.max(1e14, naCm3);
  const nd = Math.max(1e14, ndCm3);
  const vr = Math.max(0, vReverseV);

  const vbiV = VT_300K * Math.log((na * nd) / (NI_SI_CM3 * NI_SI_CM3));
  const vTot = Math.max(0.05, vbiV + vr);
  const wCm = Math.sqrt(((2 * EPS_SI_F_CM * vTot) / Q_ELECTRON) * (1 / na + 1 / nd));
  const xpCm = wCm * (nd / (na + nd));
  const xnCm = wCm * (na / (na + nd));
  const eMaxVPerCm = (2 * vTot) / Math.max(1e-9, wCm);
  const cjFPerCm2 = EPS_SI_F_CM / Math.max(1e-9, wCm);
  // 1 cm^2 = 1e8 um^2 -> F/cm^2 * 1e-8 * 1e15 = fF/um^2
  const cjFfPerUm2 = cjFPerCm2 * 1e7;

  return {
    vbiV,
    totalWidthNm: wCm * 1e7,
    xpNm: xpCm * 1e7,
    xnNm: xnCm * 1e7,
    eMaxVPerCm,
    cjFfPerUm2,
    totalCapFf: cjFfPerUm2 * areaUm2,
  };
}

export interface MosfetPhysicsInput {
  readonly wUm: number;
  readonly lUm: number;
  readonly toxNm: number;
  readonly vgs: number;
  readonly vds: number;
  readonly dopingCm3: number;
  readonly shortChannel: boolean;
}

export interface MosfetPhysicsPlots {
  readonly region: 'cutoff' | 'triode' | 'saturation';
  readonly idsMa: number;
  readonly vthV: number;
  readonly gmMs: number;
  readonly vdsGrid: readonly number[];
  readonly idVdsFamilies: ReadonlyArray<{
    readonly vgsLabel: number;
    readonly idsMa: readonly number[];
  }>;
  readonly vgsGrid: readonly number[];
  readonly idVgsCurveMa: readonly number[];
}

export function computeMosfetPhysicsPlots(input: MosfetPhysicsInput): MosfetPhysicsPlots {
  const phiF = VT_300K * Math.log(Math.max(1e15, input.dopingCm3) / NI_SI_CM3);
  const toxM = Math.max(1.5e-9, input.toxNm * 1e-9);
  const cox = EPS_OX / toxM;
  const gamma = Math.sqrt(2 * (EPS_SI_F_CM * 1e2) * Q_ELECTRON * (input.dopingCm3 * 1e6)) / cox;
  const vtoShift =
    DEFAULT_NMOS_MODEL.vto + 0.12 * Math.log10(Math.max(1e15, input.dopingCm3) / 1e17);

  const model = {
    ...DEFAULT_NMOS_MODEL,
    tox: toxM,
    phi: 2 * phiF,
    gamma,
    vto: vtoShift,
  };

  const wM = input.wUm * 1e-6;
  const lM = input.lUm * 1e-6;
  const op = evaluateMosfet(
    model,
    wM,
    lM,
    input.vgs,
    input.vds,
    0,
    0,
    0,
    0,
    0,
    0,
    input.shortChannel,
  );

  const vdsGrid = Array.from({ length: 37 }, (_, i) => Number((i * 0.05).toFixed(2)));
  const familyVgs = [0.6, 1.0, 1.4, 1.8];
  const idVdsFamilies = familyVgs.map((vg) => ({
    vgsLabel: vg,
    idsMa: vdsGrid.map(
      (vd) => evaluateMosfet(model, wM, lM, vg, vd, 0, 0, 0, 0, 0, 0, input.shortChannel).ids * 1e3,
    ),
  }));

  const vgsGrid = Array.from({ length: 37 }, (_, i) => Number((i * 0.05).toFixed(2)));
  const idVgsCurveMa = vgsGrid.map(
    (vg) =>
      evaluateMosfet(model, wM, lM, vg, input.vds, 0, 0, 0, 0, 0, 0, input.shortChannel).ids * 1e3,
  );

  return {
    region: op.region,
    idsMa: op.ids * 1e3,
    vthV: op.vth,
    gmMs: op.gm * 1e3,
    vdsGrid,
    idVdsFamilies,
    vgsGrid,
    idVgsCurveMa,
  };
}
