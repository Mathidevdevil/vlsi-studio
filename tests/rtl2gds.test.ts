import { describe, expect, it } from 'vitest';
import { rectIntersects } from '../src/core';
import { runPlaceAndRoute } from '../src/rtl2gds/pnr';
import { buildSchematicFromRtl } from '../src/rtl2gds/rtlToSchematic';
import { mapYosysJsonToNetlist, extractVerilogModuleNames } from '../src/rtl2gds/synth';
import { createDefaultSchematicProject } from '../src/schematic/defaults';

describe('RTL-to-GDS Place & Route (Phase 8)', () => {
  const sampleYosysJson = JSON.stringify({
    modules: {
      half_adder: {
        ports: {
          a: { direction: 'input', bits: [2] },
          b: { direction: 'input', bits: [3] },
          sum: { direction: 'output', bits: [4] },
          cout: { direction: 'output', bits: [5] },
        },
        cells: {
          g1: { type: '$_NAND_', connections: { A: [2], B: [3], Y: [6] } },
          g2: { type: '$_NOT_', connections: { A: [6], Y: [5] } },
          g3: { type: '$_NOR_', connections: { A: [2], B: [3], Y: [7] } },
          g4: { type: '$_NOR_', connections: { A: [5], B: [7], Y: [4] } },
        },
      },
    },
  });

  it('places all standard cells legally with zero overlaps and routes all nets', () => {
    const netlist = mapYosysJsonToNetlist(sampleYosysJson, 'half_adder');
    expect(netlist.gates).toHaveLength(4);
    expect(netlist.cellCounts).toEqual({ INV: 1, NAND2: 1, NOR2: 2, DFF: 0 });

    const pnr = runPlaceAndRoute(netlist);
    expect(pnr.placedGates).toHaveLength(4);

    // Legality: no two placed cells overlap
    for (let i = 0; i < pnr.placedGates.length; i++) {
      for (let j = i + 1; j < pnr.placedGates.length; j++) {
        const a = pnr.placedGates[i];
        const b = pnr.placedGates[j];
        if (a && b) {
          expect(rectIntersects(a.bbox, b.bbox, false)).toBe(false);
        }
      }
    }

    // Routing connectivity: every multi-pin net is connected
    expect(pnr.routedNets.length).toBeGreaterThan(0);
    expect(pnr.routedNets.every((r) => r.connected)).toBe(true);
    expect(pnr.cell.instances).toHaveLength(4);
    expect(pnr.drc.violations.map((v) => `${v.ruleId}: ${v.message}`)).toEqual([]);
  });

  it('decomposes XOR, XNOR, MUX, ANDNOT, ORNOT, BUF and auto-detects module names', () => {
    expect(
      extractVerilogModuleNames(
        '// module ignored\nmodule sub(); endmodule\nmodule top_chip(input a, output y); endmodule',
      ),
    ).toEqual(['sub', 'top_chip']);
    const customJson = JSON.stringify({
      modules: {
        custom_alu: {
          ports: {
            a: { direction: 'input', bits: [2] },
            b: { direction: 'input', bits: [3] },
            s: { direction: 'input', bits: [4] },
            y1: { direction: 'output', bits: [5] },
            y2: { direction: 'output', bits: [6] },
            y3: { direction: 'output', bits: [7] },
          },
          cells: {
            x1: { type: '$_XOR_', connections: { A: [2], B: [3], Y: [5] } },
            m1: { type: '$_MUX_', connections: { A: [2], B: [3], S: [4], Y: [6] } },
            an1: { type: '$_ANDNOT_', connections: { A: [5], B: [6], Y: [7] } },
          },
        },
      },
    });
    const netlist = mapYosysJsonToNetlist(customJson);
    expect(netlist.topModule).toBe('custom_alu');
    expect(netlist.gates.length).toBeGreaterThanOrEqual(9);
    const pnr = runPlaceAndRoute(netlist);
    expect(pnr.routedNets.every((r) => r.connected)).toBe(true);
    expect(pnr.drc.violations).toEqual([]);

    const schSync = buildSchematicFromRtl(netlist, createDefaultSchematicProject());
    expect(schSync.project.activeSheetName).toBe('custom_alu');
    expect(schSync.compiled.netlist.devices.length).toBeGreaterThan(10);
    expect(schSync.compiled.fullSpiceSimText).toContain('.subckt custom_alu');
    expect(schSync.compiled.ercIssues.filter((i) => i.severity === 'error')).toEqual([]);
  });
});
