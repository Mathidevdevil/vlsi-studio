import { describe, expect, it } from 'vitest';
import {
  computeMosCapacitor,
  computeMosfetPhysicsPlots,
  computePnJunction,
} from '../src/physics/equations';

describe('Device Physics Equations (Phase 7)', () => {
  it('computes MOS capacitor regimes (accumulation, depletion, inversion) and Vth', () => {
    const acc = computeMosCapacitor(3e17, 6.0, -1.2);
    expect(acc.regime).toBe('accumulation');
    expect(acc.depletionWidthNm).toBe(0);

    const dep = computeMosCapacitor(3e17, 6.0, 0.0);
    expect(dep.regime).toBe('depletion');
    expect(dep.depletionWidthNm).toBeGreaterThan(0);

    const inv = computeMosCapacitor(3e17, 6.0, 1.2);
    expect(inv.regime).toBe('inversion');
    expect(inv.vth).toBeGreaterThan(0.2);
    expect(inv.vth).toBeLessThan(1.0);
  });

  it('computes PN junction built-in potential, depletion width, and capacitance scaling', () => {
    const zeroBias = computePnJunction(1e17, 1e18, 0, 10);
    const revBias = computePnJunction(1e17, 1e18, 2.0, 10);
    expect(zeroBias.vbiV).toBeGreaterThan(0.75);
    expect(zeroBias.vbiV).toBeLessThan(1.0);
    expect(revBias.totalWidthNm).toBeGreaterThan(zeroBias.totalWidthNm);
    expect(revBias.cjFfPerUm2).toBeLessThan(zeroBias.cjFfPerUm2);
    expect(revBias.xpNm).toBeGreaterThan(revBias.xnNm);
  });

  it('uses shared SPICE MOSFET model for cutoff, triode, and saturation regions', () => {
    const cutoff = computeMosfetPhysicsPlots({
      wUm: 1.8,
      lUm: 0.18,
      toxNm: 4.1,
      vgs: 0.2,
      vds: 1.0,
      dopingCm3: 1e17,
      shortChannel: false,
    });
    expect(cutoff.region).toBe('cutoff');

    const triode = computeMosfetPhysicsPlots({
      wUm: 1.8,
      lUm: 0.18,
      toxNm: 4.1,
      vgs: 1.5,
      vds: 0.2,
      dopingCm3: 1e17,
      shortChannel: false,
    });
    expect(triode.region).toBe('triode');

    const sat = computeMosfetPhysicsPlots({
      wUm: 1.8,
      lUm: 0.18,
      toxNm: 4.1,
      vgs: 1.5,
      vds: 1.5,
      dopingCm3: 1e17,
      shortChannel: false,
    });
    expect(sat.region).toBe('saturation');
    expect(sat.idsMa).toBeGreaterThan(triode.idsMa);
  });
});
