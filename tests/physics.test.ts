import { describe, expect, it } from 'vitest';
import {
  computeMosCapacitor,
  computeMosfetPhysicsPlots,
  computePnJunction,
} from '../src/physics/equations';
import {
  TECH_STACK_SKY130A,
  buildMergedEdgePositions,
  buildPdkProcessStack,
  computeLayerZSpan,
  resolveContactLowerLayer,
} from '../src/physics/techStack';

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

  it('maintains SKY130A stackup order, gate-oxide clearance, and exact via continuity across zScale and explode', () => {
    const stack = buildPdkProcessStack('sky130A');
    const diff = stack.ndiff;
    const poly = stack.poly;
    const m1 = stack.metal1;
    const m2 = stack.metal2;
    const m5 = stack.metal5;
    const via1 = stack.via1;
    const via4 = stack.via4;
    const contact = stack.contact;
    if (!diff || !poly || !m1 || !m2 || !m5 || !via1 || !via4 || !contact) {
      throw new Error('Missing expected SKY130A stack layers');
    }

    // Gate oxide offset prevents poly/diff Z-fighting
    expect(poly.zMinUm).toBeGreaterThan(diff.zMaxUm);
    expect(TECH_STACK_SKY130A.length).toBeGreaterThan(10);

    // Exact via continuity across zScale=3.0 and exploded view 60%
    for (const exp of [0, 0.6, 1.0]) {
      const m1Span = computeLayerZSpan(m1, stack, 3.0, exp);
      const m2Span = computeLayerZSpan(m2, stack, 3.0, exp);
      const v1Span = computeLayerZSpan(via1, stack, 3.0, exp);
      expect(v1Span.zMinUm).toBeCloseTo(m1Span.zMaxUm, 6);
      expect(v1Span.zMaxUm).toBeCloseTo(m2Span.zMinUm, 6);

      const polySpan = computeLayerZSpan(poly, stack, 3.0, exp);
      const diffSpan = computeLayerZSpan(diff, stack, 3.0, exp);
      const cPoly = computeLayerZSpan(contact, stack, 3.0, exp, 'poly');
      const cDiff = computeLayerZSpan(contact, stack, 3.0, exp, 'ndiff');
      expect(cPoly.zMinUm).toBeCloseTo(polySpan.zMaxUm, 6);
      expect(cPoly.zMaxUm).toBeCloseTo(m1Span.zMinUm, 6);
      expect(cDiff.zMinUm).toBeCloseTo(diffSpan.zMaxUm, 6);
      expect(cDiff.zMaxUm).toBeCloseTo(m1Span.zMinUm, 6);
    }

    expect(
      resolveContactLowerLayer({ x1: 100, y1: 100, x2: 200, y2: 200 }, [
        { x1: 50, y1: 120, x2: 250, y2: 180 },
      ]),
    ).toBe('poly');
    expect(
      resolveContactLowerLayer({ x1: 100, y1: 100, x2: 200, y2: 200 }, [
        { x1: 500, y1: 500, x2: 600, y2: 600 },
      ]),
    ).toBe('ndiff');

    const edges = buildMergedEdgePositions([{ cx: 0, cy: 1, cz: 0, w: 2, h: 1, d: 2 }]);
    expect(edges.length).toBe(72);

    const p45 = buildPdkProcessStack('freepdk45');
    expect(p45.metal6).toBeDefined();
    expect(p45.metal1?.zMinUm ?? 99).toBeLessThan(m1.zMinUm);
  });
});
