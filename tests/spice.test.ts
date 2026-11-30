import { describe, expect, it } from 'vitest';
import { BuiltInSpiceEngine } from '../src/spice/engine';
import { K_BOLTZMANN } from '../src/spice/models';

const engine = new BuiltInSpiceEngine();

describe('SPICE Engine vs Analytic Solutions (Phase 5)', () => {
  it('matches analytic RC step response V(t) = V0 * (1 - exp(-t/RC))', () => {
    const netlist = `* RC Step
Vin in 0 PULSE(0 2.0 0 1p 1p 20n 40n)
R1 in out 1k
C1 out 0 1p
.tran 20p 5n
.end`;
    const res = engine.simulate(netlist);
    expect(res.analysisKind).toBe('tran');
    const outTrace = res.traces.find((t) => t.name === 'V(out)');
    expect(outTrace).toBeDefined();

    // Check at t ~= 1ns (1 * tau): V(out) ~= 2.0 * (1 - e^-1) = 1.2642 V
    const idx1ns = res.xValues.findIndex((t) => t >= 1e-9);
    expect(idx1ns).toBeGreaterThan(0);
    const tVal = res.xValues[idx1ns] ?? 0;
    const vSim = outTrace?.values[idx1ns] ?? 0;
    const vExact = 2.0 * (1 - Math.exp(-tVal / 1e-9));
    expect(Math.abs(vSim - vExact)).toBeLessThan(0.03);
  });

  it('matches analytic RLC series resonant AC frequency f0 = 1/(2*pi*sqrt(L*C))', () => {
    // L = 1uH, C = 1nF -> f0 = 1 / (2*pi*sqrt(1e-15)) ~= 5.0329 MHz
    const netlist = `* RLC Bandpass
Vin in 0 DC 0 AC 1
L1 in n1 1u
C1 n1 out 1n
R1 out 0 50
.ac dec 40 1e5 1e8
.end`;
    const res = engine.simulate(netlist);
    const outTrace = res.traces.find((t) => t.name === 'V(out)');
    expect(outTrace).toBeDefined();

    let peakIdx = 0;
    let peakVal = -1;
    (outTrace?.values ?? []).forEach((v, idx) => {
      if (v > peakVal) {
        peakVal = v;
        peakIdx = idx;
      }
    });
    const fPeak = res.xValues[peakIdx] ?? 0;
    const fExact = 1 / (2 * Math.PI * Math.sqrt(1e-6 * 1e-9));
    expect(Math.abs(fPeak - fExact) / fExact).toBeLessThan(0.08);
    expect(peakVal).toBeCloseTo(1.0, 1);
  });

  it('matches analytic Level-1 MOSFET saturation DC curve', () => {
    const netlist = `* NMOS DC Sweep
Vgs g 0 DC 1.2
Vds d 0 DC 1.5
Mn d g 0 0 nmos_180 W=1.8u L=0.18u
.dc Vgs 0 1.8 0.1
.end`;
    const res = engine.simulate(netlist);
    const iVds = res.traces.find((t) => t.name === 'I(Vds)');
    expect(iVds).toBeDefined();

    // At Vgs = 1.2V, Vds = 1.5V, Vto=0.45, KP=180u, W/L=10, LAMBDA=0.08:
    // Id_mag = 0.5 * 180u * 10 * (1.2 - 0.45)^2 * (1 + 0.08 * 1.5) = 0.5 * 1.8m * 0.5625 * 1.12 = 0.567 mA
    const idx = res.xValues.findIndex((v) => Math.abs(v - 1.2) < 1e-6);
    expect(idx).toBeGreaterThan(-1);
    const iSim = Math.abs(iVds?.values[idx] ?? 0);
    const iAnalytic = 0.5 * 180e-6 * 10 * Math.pow(1.2 - 0.45, 2) * (1 + 0.08 * 1.5);
    expect(Math.abs(iSim - iAnalytic) / iAnalytic).toBeLessThan(0.01);
  });

  it('matches analytic resistor thermal noise sqrt(4kTR)', () => {
    const r = 10000;
    const netlist = `* Thermal Noise
Vin in 0 DC 0 AC 1
R1 in out 10k
.noise V(out) Vin dec 5 100 10k
.end`;
    const res = engine.simulate(netlist);
    const onoise = res.traces.find((t) => t.name === 'onoise_spectrum');
    expect(onoise).toBeDefined();
    const expected = Math.sqrt(4 * K_BOLTZMANN * 300.15 * r);
    const simVal = onoise?.values[0] ?? 0;
    expect(Math.abs(simVal - expected) / expected).toBeLessThan(0.01);
  });

  it('supports .subckt expansion and .meas evaluation', () => {
    const netlist = `* Subckt Divider
.subckt DIV in out
R1 in out 1k
R2 out 0 1k
.ends DIV
Vin in 0 PULSE(0 2.0 0 1p 1p 5n 10n)
X1 in mid DIV
.tran 50p 2n
.meas tran max_mid MAX V(mid)
.end`;
    const res = engine.simulate(netlist);
    const meas = res.measurements.find((m) => m.name === 'max_mid');
    expect(meas?.value).toBeCloseTo(1.0, 2);
  });
});
