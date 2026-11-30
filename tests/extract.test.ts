import { describe, expect, it } from 'vitest';
import { DEFAULT_TECH, createDefaultLibrary } from '../src/core';
import { extractCellNetlist } from '../src/extract/extractor';

describe('Layout Extraction Engine (Phase 4)', () => {
  const lib = createDefaultLibrary();

  it('extracts INV with 1 NMOS + 1 PMOS, exact W/L, connectivity, and parasitics', () => {
    const res = extractCellNetlist(lib, 'INV', DEFAULT_TECH, true);
    expect(res.devices).toHaveLength(2);

    const nmos = res.devices.find((d) => d.type === 'nmos');
    const pmos = res.devices.find((d) => d.type === 'pmos');
    expect(nmos).toBeDefined();
    expect(pmos).toBeDefined();

    expect(nmos?.wNm).toBe(800);
    expect(nmos?.lNm).toBe(180);
    expect(nmos?.gateNet).toBe('A');
    expect([nmos?.sourceNet, nmos?.drainNet].sort()).toEqual(['VSS', 'Y']);
    expect(nmos?.bodyNet).toBe('VSS');

    expect(pmos?.wNm).toBe(1000);
    expect(pmos?.lNm).toBe(180);
    expect(pmos?.gateNet).toBe('A');
    expect([pmos?.sourceNet, pmos?.drainNet].sort()).toEqual(['VDD', 'Y']);
    expect(pmos?.bodyNet).toBe('VDD');

    const netY = res.nets.find((n) => n.name === 'Y');
    expect(netY?.totalCapFf).toBeGreaterThan(0);
    expect(netY?.totalResOhm).toBeGreaterThan(0);
    expect(res.spiceText).toContain('.subckt INV');
    expect(res.spiceText).toContain('nmos_180');
    expect(res.spiceText).toContain('pmos_180');
  });

  it('extracts NAND2 with 2 series NMOS and 2 parallel PMOS', () => {
    const res = extractCellNetlist(lib, 'NAND2', DEFAULT_TECH, false);
    const nmos = res.devices.filter((d) => d.type === 'nmos');
    const pmos = res.devices.filter((d) => d.type === 'pmos');
    expect(nmos).toHaveLength(2);
    expect(pmos).toHaveLength(2);

    // Parallel PMOS: both connect VDD <-> Y
    for (const p of pmos) {
      expect([p.sourceNet, p.drainNet].sort()).toEqual(['VDD', 'Y']);
    }
    // Series NMOS: share an internal net (neither VDD nor VSS nor Y)
    const nNetsA = new Set([nmos[0]?.sourceNet, nmos[0]?.drainNet]);
    const nNetsB = new Set([nmos[1]?.sourceNet, nmos[1]?.drainNet]);
    const shared = Array.from(nNetsA).filter((n) => n !== undefined && nNetsB.has(n));
    expect(shared).toHaveLength(1);
    expect(shared[0]).not.toBe('VSS');
    expect(shared[0]).not.toBe('Y');
  });

  it('extracts NOR2 with 2 parallel NMOS and 2 series PMOS', () => {
    const res = extractCellNetlist(lib, 'NOR2', DEFAULT_TECH, false);
    const nmos = res.devices.filter((d) => d.type === 'nmos');
    const pmos = res.devices.filter((d) => d.type === 'pmos');
    expect(nmos).toHaveLength(2);
    expect(pmos).toHaveLength(2);

    // Parallel NMOS: both connect VSS <-> Y
    for (const n of nmos) {
      expect([n.sourceNet, n.drainNet].sort()).toEqual(['VSS', 'Y']);
    }
    // Series PMOS: share an internal net
    const pNetsA = new Set([pmos[0]?.sourceNet, pmos[0]?.drainNet]);
    const pNetsB = new Set([pmos[1]?.sourceNet, pmos[1]?.drainNet]);
    const shared = Array.from(pNetsA).filter((n) => n !== undefined && pNetsB.has(n));
    expect(shared).toHaveLength(1);
    expect(shared[0]).not.toBe('VDD');
    expect(shared[0]).not.toBe('Y');
  });

  it('extracts TGATE with split EN / ENB gates between A and B', () => {
    const res = extractCellNetlist(lib, 'TGATE', DEFAULT_TECH, false);
    expect(res.devices).toHaveLength(2);
    const nmos = res.devices.find((d) => d.type === 'nmos');
    const pmos = res.devices.find((d) => d.type === 'pmos');
    expect(nmos?.gateNet).toBe('EN');
    expect(pmos?.gateNet).toBe('ENB');
    expect([nmos?.sourceNet, nmos?.drainNet].sort()).toEqual(['A', 'B']);
    expect([pmos?.sourceNet, pmos?.drainNet].sort()).toEqual(['A', 'B']);
  });
});
