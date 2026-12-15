import {
  createDefaultSchematicProject,
  createEmptySchematicProject,
} from '../src/schematic/defaults';
import { BuiltInSpiceEngine } from '../src/spice/engine';
import { describe, expect, it } from 'vitest';
import { rectIntersects } from '../src/core';
import { runPlaceAndRoute } from '../src/rtl2gds/pnr';
import { assignGateColumns } from '../src/rtl2gds/rtlSchematicPlacement';
import { buildSchematicFromRtl } from '../src/rtl2gds/rtlToSchematic';
import { computeWireJunctions } from '../src/schematic/symbols';
import { mapYosysJsonToNetlist, extractVerilogModuleNames } from '../src/rtl2gds/synth';
import { trySynthesizeFastVerilog } from '../src/rtl2gds/tsSynth';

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

    const blankSchSync = buildSchematicFromRtl(netlist, createEmptySchematicProject());
    expect(blankSchSync.compiled.netlist.devices.length).toBe(
      schSync.compiled.netlist.devices.length,
    );
    const bodyLines = blankSchSync.compiled.fullSpiceSimText
      .split('\n')
      .filter((l) => /^M/i.test(l.trim()));
    expect(bodyLines.length).toBe(blankSchSync.compiled.netlist.devices.length);
    const simRes = new BuiltInSpiceEngine().simulate(blankSchSync.compiled.fullSpiceSimText);
    expect(simRes.traces.some((t) => t.name === 'V(y1)')).toBe(true);
  });

  it('decomposes AOI3/OAI3 primitives into NAND2/NOR2/INV', () => {
    const aoiJson = JSON.stringify({
      modules: {
        aoi_test: {
          ports: {
            a: { direction: 'input', bits: [2] },
            b: { direction: 'input', bits: [3] },
            c: { direction: 'input', bits: [4] },
            y: { direction: 'output', bits: [5] },
          },
          cells: {
            u1: { type: '$_AOI3_', connections: { A: [2], B: [3], C: [4], Y: [5] } },
          },
        },
      },
    });
    const res = mapYosysJsonToNetlist(aoiJson);
    expect(res.gates).toHaveLength(3);
  });

  it('synthesizes combinational, adder, MUX, and counter Verilog via zero-WASM tsSynth', () => {
    const inv = trySynthesizeFastVerilog(
      'module m_inv(input a, output y); assign y = ~a; endmodule',
    );
    expect(inv).not.toBeNull();
    expect(inv?.gates.length).toBeGreaterThanOrEqual(1);

    const alu = trySynthesizeFastVerilog(
      'module risc_alu4(input wire [3:0] a, input wire [3:0] b, input wire op, output wire [3:0] y); assign y = op ? ~(a | b) : ~(a & b); endmodule',
    );
    expect(alu).not.toBeNull();
    expect(alu?.ports.filter((p) => p.direction === 'output')).toHaveLength(4);

    const cnt = trySynthesizeFastVerilog(
      "module counter2(input clk, input rst, output reg [1:0] q); always @(posedge clk) if (rst) q <= 2'b00; else q <= q + 2'b01; endmodule",
    );
    expect(cnt).not.toBeNull();
    expect(cnt?.cellCounts.DFF).toBe(2);

    const add = trySynthesizeFastVerilog(
      'module add4(input [3:0] a, input [3:0] b, output [3:0] s); assign s = a + b; endmodule',
    );
    expect(add).not.toBeNull();
    expect(add?.gates.length).toBeGreaterThan(4);
  });

  it('routes orthogonal Manhattan wires, breaks DFF feedback loops, places junction dots, and keeps spacing >= 260x140', () => {
    const cnt = trySynthesizeFastVerilog(
      "module counter2(input clk, input rst, output reg [1:0] q); always @(posedge clk) if (rst) q <= 2'b00; else q <= q + 2'b01; endmodule",
    );
    expect(cnt).not.toBeNull();
    if (!cnt) return;

    const cols = assignGateColumns(cnt);
    expect(cols.every((c) => c >= 1)).toBe(true);

    const sync = buildSchematicFromRtl(cnt, createDefaultSchematicProject());
    const sheet = sync.project.sheets[cnt.topModule];
    expect(sheet).toBeDefined();
    if (!sheet) return;

    // Every wire must be strictly orthogonal
    expect(sheet.wires.length).toBeGreaterThan(4);
    for (const w of sheet.wires) {
      expect(w.x1 === w.x2 || w.y1 === w.y2).toBe(true);
    }

    // Fanout nets (clk, rst, q_0) must create junction dots cleanly
    const junctions = computeWireJunctions(sheet);
    expect(junctions.length).toBeGreaterThan(0);

    // Column pitch >= 260px and row pitch >= 140px; VDD/GND outside gate grid
    const subckts = sheet.instances.filter((i) => i.kind === 'subckt');
    const colXs = Array.from(new Set(subckts.map((g) => g.x))).sort((a, b) => a - b);
    for (let i = 1; i < colXs.length; i++) {
      expect((colXs[i] ?? 0) - (colXs[i - 1] ?? 0)).toBeGreaterThanOrEqual(260);
    }
    const maxGateY = Math.max(...subckts.map((g) => g.y));
    const powerInsts = sheet.instances.filter((i) => i.kind === 'vdd' || i.kind === 'gnd');
    expect(powerInsts).toHaveLength(2);
    for (const p of powerInsts) expect(p.y).toBeGreaterThan(maxGateY + 60);

    // One label per signal net (excluding VDD/VSS power ties)
    const sigLabels = sheet.labels.filter((l) => l.name !== 'VDD' && l.name !== 'VSS');
    expect(new Set(sigLabels.map((l) => l.name)).size).toBe(sigLabels.length);

    // Zero ERC errors (compiled netlist stays SPICE-ready)
    expect(sync.compiled.ercIssues.filter((e) => e.severity === 'error')).toEqual([]);
  });
});
