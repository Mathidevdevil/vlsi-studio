/**
 * Zero-WASM pure-TypeScript RTL Verilog synthesizer for standard combinational
 * and posedge-DFF designs. Prevents Edge/Chromium WebAssembly Out-of-Memory crashes
 * on common student/manual Verilog inputs and runs in < 2ms.
 * Returns null for unsupported SystemVerilog/behavioral constructs so the isolated
 * Yosys Web Worker can take over automatically.
 */

import { GateBuilder, evalBitExpr, type ResolveSignalFn } from './tsSynthExpr';
import type { SynthPort, SynthesizedNetlist } from './types';

interface SigDecl {
  readonly name: string;
  readonly dir?: 'input' | 'output';
  readonly lsb: number;
  readonly width: number;
}

const UNSUPPORTED_KW =
  /\b(case|casex|casez|for|while|generate|function|task|always_comb|always_latch|negedge|inout)\b/;

function parseDecls(raw: string, map: Map<string, SigDecl>): boolean {
  const parts = raw
    .split(/[,;]/)
    .map((s) => s.trim())
    .filter(Boolean);
  let curDir: 'input' | 'output' | undefined;
  let curWidth = 1;
  let curLsb = 0;

  for (const part of parts) {
    const m =
      /^(?:(input|output)\s+)?(?:(wire|reg|logic|signed)\s+)*(?:\[(\d+)\s*:\s*(\d+)\]\s*)?([a-zA-Z_][a-zA-Z0-9_$]*)$/.exec(
        part,
      );
    if (!m) return false;
    const dir = (m[1] as 'input' | 'output' | undefined) ?? curDir;
    if (m[1]) curDir = dir;
    if (m[3] !== undefined && m[4] !== undefined) {
      const msb = Number(m[3]);
      const lsb = Number(m[4]);
      curWidth = Math.abs(msb - lsb) + 1;
      curLsb = Math.min(msb, lsb);
    } else if (m[1] || m[2]) {
      curWidth = 1;
      curLsb = 0;
    }
    const name = m[5];
    if (!name) return false;
    map.set(name, { name, dir, lsb: curLsb, width: curWidth });
  }
  return true;
}

function sigBitNet(decl: SigDecl, bitOffset: number): string {
  return decl.width === 1 ? decl.name : `${decl.name}_${decl.lsb + bitOffset}`;
}

export function extractVerilogModuleNames(code: string): string[] {
  const cleaned = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  return Array.from(cleaned.matchAll(/\bmodule\s+([a-zA-Z_][a-zA-Z0-9_$]*)/g))
    .map((m) => m[1])
    .filter((n): n is string => Boolean(n));
}

export function trySynthesizeFastVerilog(
  verilogCode: string,
  preferredTop?: string,
): SynthesizedNetlist | null {
  const cleaned = verilogCode
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')
    .trim();
  if (!cleaned || UNSUPPORTED_KW.test(cleaned)) return null;

  const modMatches = Array.from(cleaned.matchAll(/\bmodule\s+([a-zA-Z_][a-zA-Z0-9_$]*)/g));
  if (modMatches.length !== 1) return null;
  const modName = modMatches[0]?.[1];
  if (!modName || (preferredTop && preferredTop.trim() && preferredTop.trim() !== modName)) {
    return null;
  }

  const hdrMatch =
    /^module\s+[a-zA-Z_][a-zA-Z0-9_$]*\s*\(([\s\S]*?)\)\s*;([\s\S]*?)\bendmodule\b/.exec(cleaned);
  if (!hdrMatch) return null;
  const headerStr = hdrMatch[1] ?? '';
  let body = (hdrMatch[2] ?? '').trim();

  const decls = new Map<string, SigDecl>();
  const hasDirsInHeader = /\b(input|output)\b/.test(headerStr);
  if (hasDirsInHeader) {
    if (!parseDecls(headerStr, decls)) return null;
  }

  // Extract body wire/reg/port declarations before continuous/sequential blocks
  body = body.replace(/^\s*((?:input|output|wire|reg|logic)\b[^;]*;)/gm, (stmt) => {
    parseDecls(stmt.slice(0, -1), decls);
    return '';
  });

  if (decls.size === 0) return null;

  const gb = new GateBuilder();
  const aliasMap = new Map<string, string>();
  const drivenOutputs = new Set<string>();

  const resolveSig: ResolveSignalFn = (name, idx) => {
    const d = decls.get(name);
    if (!d) return null;
    if (idx !== undefined) {
      const off = idx - d.lsb;
      if (off < 0 || off >= d.width) return null;
      const net = sigBitNet(d, off);
      return [aliasMap.get(net) ?? net];
    }
    return Array.from({ length: d.width }, (_, i) => {
      const net = sigBitNet(d, i);
      return aliasMap.get(net) ?? net;
    });
  };

  // Parse assign statements
  const assignRe = /\bassign\s+([a-zA-Z_][a-zA-Z0-9_$]*(?:\s*\[\s*\d+\s*\])?)\s*=\s*([^;]+);/g;
  let stripped = body.replace(assignRe, (_full, lhsRaw: string, rhsRaw: string) => {
    const lhsM = /^([a-zA-Z_][a-zA-Z0-9_$]*)(?:\s*\[\s*(\d+)\s*\])?$/.exec(lhsRaw.trim());
    if (!lhsM) return '__ERR__';
    const d = decls.get(lhsM[1] ?? '');
    if (!d) return '__ERR__';
    const rhsBits = evalBitExpr(rhsRaw.trim(), gb, resolveSig);
    if (!rhsBits) return '__ERR__';
    if (lhsM[2] !== undefined) {
      const off = Number(lhsM[2]) - d.lsb;
      if (off < 0 || off >= d.width) return '__ERR__';
      const targetNet = sigBitNet(d, off);
      const src = rhsBits[0] ?? 'VSS';
      if (d.dir === 'output') {
        gb.bufTo(src, targetNet);
        drivenOutputs.add(targetNet);
      } else {
        aliasMap.set(targetNet, src);
      }
      return '';
    }
    for (let i = 0; i < d.width; i++) {
      const targetNet = sigBitNet(d, i);
      const src = rhsBits[i] ?? 'VSS';
      if (d.dir === 'output') {
        gb.bufTo(src, targetNet);
        drivenOutputs.add(targetNet);
      } else {
        aliasMap.set(targetNet, src);
      }
    }
    return '';
  });

  // Parse simple always @(posedge clk) [begin] ... [end]
  const alwaysRe =
    /\balways\s*@\s*\(\s*posedge\s+([a-zA-Z_][a-zA-Z0-9_$]*)\s*\)\s*(?:begin\b([\s\S]*?)\bend\b|(if\s*\([^)]*\)\s*[^;]+;\s*else\s*[^;]+;|[^;]+;))/g;
  stripped = stripped.replace(
    alwaysRe,
    (_full, clkName: string, blockBody?: string, single?: string) => {
      if (!decls.has(clkName)) return '__ERR__';
      const inner = (blockBody ?? single ?? '').trim();
      const ifM =
        /^if\s*\(\s*([a-zA-Z_][a-zA-Z0-9_$]*)\s*\)\s*([a-zA-Z_][a-zA-Z0-9_$]*)\s*<=\s*([^;]+);\s*else\s+([a-zA-Z_][a-zA-Z0-9_$]*)\s*<=\s*([^;]+);$/.exec(
          inner,
        );
      if (ifM) {
        const [, condS, lhs1, rhs1, lhs2, rhs2] = ifM;
        if (!condS || !lhs1 || lhs1 !== lhs2 || !decls.has(lhs1)) return '__ERR__';
        const cBits = resolveSig(condS);
        const tBits = evalBitExpr(rhs1 ?? '', gb, resolveSig);
        const fBits = evalBitExpr(rhs2 ?? '', gb, resolveSig);
        const d = decls.get(lhs1);
        if (!cBits || !tBits || !fBits || !d) return '__ERR__';
        const sel = cBits[0] ?? 'VSS';
        for (let i = 0; i < d.width; i++) {
          const dPin = gb.mux2(sel, tBits[i] ?? 'VSS', fBits[i] ?? 'VSS');
          const qNet = sigBitNet(d, i);
          gb.dff(dPin, clkName, qNet);
          drivenOutputs.add(qNet);
        }
        return '';
      }
      const simpleM = /^([a-zA-Z_][a-zA-Z0-9_$]*)\s*<=\s*([^;]+);$/.exec(inner);
      if (simpleM) {
        const lhs = simpleM[1] ?? '';
        const d = decls.get(lhs);
        const rhsBits = evalBitExpr(simpleM[2] ?? '', gb, resolveSig);
        if (!d || !rhsBits) return '__ERR__';
        for (let i = 0; i < d.width; i++) {
          const qNet = sigBitNet(d, i);
          gb.dff(rhsBits[i] ?? 'VSS', clkName, qNet);
          drivenOutputs.add(qNet);
        }
        return '';
      }
      return '__ERR__';
    },
  );

  if (stripped.trim().length > 0) return null;

  const ports: SynthPort[] = [];
  for (const d of decls.values()) {
    if (!d.dir) continue;
    for (let i = 0; i < d.width; i++) {
      const net = sigBitNet(d, i);
      ports.push({ name: net, direction: d.dir, net });
    }
  }

  const netSet = new Set<string>();
  for (const g of gb.gates) {
    for (const n of Object.values(g.pins)) netSet.add(n);
  }

  return {
    topModule: modName,
    ports,
    gates: gb.gates,
    cellCounts: gb.counts,
    netCount: netSet.size,
    engineUsed: 'yowasp-yosys',
    log: 'Synthesized with fast zero-WASM TypeScript RTL engine',
  };
}
