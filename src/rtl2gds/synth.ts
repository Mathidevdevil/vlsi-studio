/**
 * Verilog synthesis via @yowasp/yosys (WebAssembly) to INV / NAND2 / NOR2 / DFF.
 * Supports arbitrary combinational, sequential, and SystemVerilog modules with auto-top resolution.
 */

import { runYosys } from '@yowasp/yosys';
import { bitToNet, mapYosysCell } from './cellMapper';
import type { GateInstance, StdCellType, SynthPort, SynthesizedNetlist } from './types';

interface YosysJsonPort {
  direction: 'input' | 'output' | 'inout';
  bits: Array<number | string>;
}

interface YosysJsonCell {
  type: string;
  connections: Record<string, Array<number | string>>;
}

interface YosysJsonModule {
  ports?: Record<string, YosysJsonPort>;
  cells?: Record<string, YosysJsonCell>;
}

interface YosysJsonOutput {
  modules?: Record<string, YosysJsonModule>;
}

export function extractVerilogModuleNames(code: string): string[] {
  const cleaned = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  return Array.from(cleaned.matchAll(/\bmodule\s+([a-zA-Z_][a-zA-Z0-9_$]*)/g))
    .map((m) => m[1])
    .filter((n): n is string => Boolean(n));
}

export function mapYosysJsonToNetlist(
  jsonText: string,
  preferredTop?: string,
  log = '',
): SynthesizedNetlist {
  const parsed = JSON.parse(jsonText) as YosysJsonOutput;
  const modules = parsed.modules ?? {};
  const modNames = Object.keys(modules);
  const topName = (preferredTop && modules[preferredTop] ? preferredTop : modNames[0]) ?? 'top';
  const mod = modules[topName];
  if (!mod) throw new Error('Yosys synthesis produced no modules');

  const ports: SynthPort[] = [];
  const bitAlias = new Map<string, string>();
  for (const [pName, pDef] of Object.entries(mod.ports ?? {})) {
    pDef.bits.forEach((bit, idx) => {
      const fullName = pDef.bits.length === 1 ? pName : `${pName}_${idx}`;
      const rawNet = bitToNet(bit);
      if (rawNet !== 'VSS' && rawNet !== 'VDD') bitAlias.set(rawNet, fullName);
      ports.push({
        name: fullName,
        direction: pDef.direction === 'output' ? 'output' : 'input',
        net: rawNet === 'VSS' || rawNet === 'VDD' ? rawNet : fullName,
      });
    });
  }

  const resolveBit = (bit: number | string | undefined): string => {
    const raw = bitToNet(bit);
    return bitAlias.get(raw) ?? raw;
  };

  const gates: GateInstance[] = [];
  const counts: Record<StdCellType, number> = { INV: 0, NAND2: 0, NOR2: 0, DFF: 0 };
  let gSeq = 0;
  const nextSeq = () => ++gSeq;

  const unsupportedTypes = new Set<string>();
  for (const [cellName, cell] of Object.entries(mod.cells ?? {})) {
    const before = gates.length;
    mapYosysCell(cellName, cell.type, cell.connections, resolveBit, nextSeq, counts, gates);
    if (gates.length === before) unsupportedTypes.add(cell.type);
  }
  if (unsupportedTypes.size > 0) {
    throw new Error(
      `Unsupported synthesized gate primitive(s): ${[...unsupportedTypes].join(', ')}. Supported: INV/NOT/BUF/NAND/NOR/AND/OR/XOR/MUX/DFF.`,
    );
  }

  // Handle pure pass-through / constant modules (e.g. assign y = a;) with a legal 2-INV buffer
  if (gates.length === 0) {
    const outPort = ports.find((p) => p.direction === 'output');
    const inPort = ports.find((p) => p.direction === 'input');
    if (outPort && inPort) {
      const mid = `buf_mid_${nextSeq()}`;
      counts.INV += 2;
      gates.push(
        { id: `g_${nextSeq()}_b1`, type: 'INV', pins: { A: inPort.net, Y: mid } },
        { id: `g_${nextSeq()}_b2`, type: 'INV', pins: { A: mid, Y: outPort.net } },
      );
    }
  }

  const netSet = new Set<string>();
  for (const g of gates) {
    for (const n of Object.values(g.pins)) netSet.add(n);
  }

  return {
    topModule: topName,
    ports,
    gates,
    cellCounts: counts,
    netCount: netSet.size,
    engineUsed: 'yowasp-yosys',
    log,
  };
}

export async function synthesizeVerilogWithYosys(
  verilogCode: string,
  topModule?: string,
): Promise<SynthesizedNetlist> {
  const declared = extractVerilogModuleNames(verilogCode);
  if (declared.length === 0) {
    throw new Error('No Verilog "module <name> (...) ... endmodule" found in editor.');
  }
  const cleanTop = topModule?.trim();
  const effectiveTop = cleanTop && declared.includes(cleanTop) ? cleanTop : undefined;
  const topCmd = effectiveTop ? `hierarchy -check -top ${effectiveTop};` : 'hierarchy -auto-top;';

  const logChunks: string[] = [];
  const decoder = new TextDecoder();
  const script = [
    'read_verilog -sv design.v;',
    topCmd,
    'proc; flatten; opt; memory; techmap;',
    'async2sync;',
    'dfflegalize -cell $_DFF_P_ x;',
    'abc -g NAND,NOR; opt_clean;',
    'write_json out.json',
  ].join(' ');

  const outFiles = await runYosys(
    ['-q', '-p', script],
    { 'design.v': verilogCode },
    {
      stdout: (bytes) => {
        if (bytes) logChunks.push(decoder.decode(bytes));
      },
      stderr: (bytes) => {
        if (bytes) logChunks.push(decoder.decode(bytes));
      },
    },
  );

  const outJson = outFiles?.['out.json'];
  if (!outJson) {
    throw new Error(`Yosys failed to produce out.json:\n${logChunks.join('')}`);
  }
  if (typeof outJson !== 'string' && !(outJson instanceof Uint8Array)) {
    throw new Error(`Yosys returned unexpected out.json format:\n${logChunks.join('')}`);
  }
  const jsonStr = typeof outJson === 'string' ? outJson : decoder.decode(outJson);
  return mapYosysJsonToNetlist(
    jsonStr,
    effectiveTop ?? declared[declared.length - 1],
    logChunks.join(''),
  );
}
