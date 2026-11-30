import { describe, expect, it } from 'vitest';
import { DEFAULT_TECH, createDefaultLibrary } from '../src/core';
import { extractCellNetlist } from '../src/extract/extractor';
import { runLvsComparison } from '../src/lvs/lvsEngine';
import { createDefaultSchematicProject } from '../src/schematic/defaults';
import { compileSchematicSheet } from '../src/schematic/netlister';

describe('Schematic ERC & LVS Engine (Phase 6)', () => {
  const lib = createDefaultLibrary();
  const schProj = createDefaultSchematicProject();

  it('matches built-in INV layout vs schematic cleanly (ERC clean + LVS MATCH)', () => {
    const lay = extractCellNetlist(lib, 'INV', DEFAULT_TECH, false);
    const sch = compileSchematicSheet(schProj, 'INV');
    expect(sch.ercIssues).toEqual([]);

    const report = runLvsComparison(lay, sch.netlist);
    expect(report.status).toBe('MATCH');
    expect(report.matchedDevices).toHaveLength(2);
    expect(report.mismatches).toEqual([]);
  });

  it('matches built-in NAND2 layout vs schematic cleanly', () => {
    const lay = extractCellNetlist(lib, 'NAND2', DEFAULT_TECH, false);
    const sch = compileSchematicSheet(schProj, 'NAND2');
    expect(sch.ercIssues).toEqual([]);

    const report = runLvsComparison(lay, sch.netlist);
    expect(report.status).toBe('MATCH');
    expect(report.matchedDevices).toHaveLength(4);
  });

  it('detects swapped connection, missing device, and wrong W sizing', () => {
    const lay = extractCellNetlist(lib, 'INV', DEFAULT_TECH, false);
    const sch = compileSchematicSheet(schProj, 'INV').netlist;

    // 1. Swapped gate connection
    const swappedSch = {
      ...sch,
      devices: sch.devices.map((d) => (d.type === 'nmos' ? { ...d, gateNet: 'Y' } : d)),
    };
    expect(runLvsComparison(lay, swappedSch).status).toBe('MISMATCH');

    // 2. Missing device
    const missingSch = {
      ...sch,
      devices: sch.devices.slice(0, 1),
    };
    const missingReport = runLvsComparison(lay, missingSch);
    expect(missingReport.status).toBe('MISMATCH');
    expect(missingReport.mismatches.some((m) => m.kind === 'unmatched_layout_device')).toBe(true);

    // 3. Wrong W sizing
    const wrongWSch = {
      ...sch,
      devices: sch.devices.map((d) => (d.type === 'nmos' ? { ...d, wNm: 1600 } : d)),
    };
    const wReport = runLvsComparison(lay, wrongWSch, { wlTolerancePct: 5 });
    expect(wReport.status).toBe('MISMATCH');
    expect(wReport.mismatches.some((m) => m.kind === 'sizing_mismatch')).toBe(true);
  });

  it('merges parallel devices and ignores dummy devices during LVS preprocessing', () => {
    const lay = extractCellNetlist(lib, 'INV', DEFAULT_TECH, false);
    const sch = compileSchematicSheet(schProj, 'INV').netlist;

    // Split NMOS W=800nm into two parallel W=400nm NMOS + add a dummy S=D transistor
    const nmosOrig = sch.devices.find((d) => d.type === 'nmos');
    const pmosOrig = sch.devices.find((d) => d.type === 'pmos');
    if (!nmosOrig || !pmosOrig) throw new Error('Missing INV devices');

    const parallelAndDummySch = {
      ...sch,
      devices: [
        pmosOrig,
        { ...nmosOrig, id: 'Mn1a', wNm: 400 },
        { ...nmosOrig, id: 'Mn1b', wNm: 400 },
        { ...nmosOrig, id: 'Mdummy', sourceNet: 'VSS', drainNet: 'VSS' },
      ],
    };
    const report = runLvsComparison(lay, parallelAndDummySch);
    expect(report.status).toBe('MATCH');
  });
});
